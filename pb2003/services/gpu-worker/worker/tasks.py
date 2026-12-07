"""Celery entry point: one task (`pb.run_job`) dispatches to the pipeline registry."""

from __future__ import annotations

import logging
import shutil
import traceback
from pathlib import Path

from pb_common.jobs import Store
from pb_common.settings import get_settings

from .celery_app import app
from .context import InputFile, JobContext, PipelineResult
from .engines import EngineUnavailable
from .export import export_media, make_thumbnail
from .notify import notify_done
from .pipelines import PIPELINES
from .progress import JobCancelled, ProgressReporter

log = logging.getLogger("pb2003.tasks")


@app.task(name="pb.run_job", bind=True)
def run_job(self, job_id: str) -> dict:
    settings = get_settings()
    store = Store.from_url(settings.redis_url)
    job = store.get_job(job_id)
    if job is None:
        log.warning("job %s vanished before start", job_id)
        return {"status": "missing"}
    if job["status"] == "cancelled":
        return {"status": "cancelled"}

    workdir = settings.work_dir / job_id
    outdir = settings.outputs_dir / job_id
    workdir.mkdir(parents=True, exist_ok=True)
    outdir.mkdir(parents=True, exist_ok=True)

    reporter = ProgressReporter(store, job_id)
    store.update_job(job_id, status="running", stage="Preparing", progress=0.01)

    try:
        ctx = JobContext(
            job=job, store=store, settings=settings, progress=reporter,
            workdir=workdir, outdir=outdir, inputs=_resolve_inputs(store, job),
        )

        reexport_from = job["params"].get("_reexportFrom")
        if reexport_from:
            result = _load_master(store, settings.outputs_dir, reexport_from)
            reporter.plan(export=1)
        else:
            pipeline = PIPELINES[job["tool"]]()
            reporter.plan(**pipeline.stages(ctx), export=pipeline.export_weight)
            result = pipeline.run(ctx)
            result = _keep_master(result, outdir)

        reporter.stage("export", "Encoding export")
        watermark = bool(job["params"].get("watermark")) and job["tool"] == "face-swap"
        out_path, out_kind = export_media(
            result.path, result.kind, job.get("export") or {}, outdir,
            watermark=watermark, alpha=result.alpha, ai_disclosure=job["tool"] in ("face-swap", "animate", "talking-head"),
            on_progress=reporter.update,
        )
        # thumbnail from the master render (FFmpeg can't decode animated WebP exports)
        preview = make_thumbnail(result.path, result.kind, outdir)

        final = store.update_job(
            job_id,
            event="done",
            status="succeeded",
            progress=1.0,
            stage="Complete",
            outputUrl=settings.media_url(out_path),
            previewUrl=settings.media_url(preview),
            outputKind=out_kind,
            telemetry={**reporter.telemetry, "engine": result.engine, "resolution": _res(out_path, out_kind), "etaSeconds": 0},
        )
        notify_done(store, final)
        return {"status": "succeeded"}

    except JobCancelled:
        store.update_job(job_id, event="done", status="cancelled", stage="Cancelled")
        return {"status": "cancelled"}
    except (EngineUnavailable, ValueError) as e:
        final = store.update_job(job_id, event="error", status="failed", stage="Failed", error=str(e))
        notify_done(store, final)
        return {"status": "failed"}
    except Exception as e:  # noqa: BLE001
        log.error("job %s failed\n%s", job_id, traceback.format_exc())
        final = store.update_job(job_id, event="error", status="failed", stage="Failed",
                                 error=f"{type(e).__name__}: {str(e)[:600]}")
        notify_done(store, final)
        return {"status": "failed"}
    finally:
        shutil.rmtree(workdir, ignore_errors=True)
        _free_vram()


def _resolve_inputs(store: Store, job: dict) -> dict[str, InputFile]:
    assets = store.get_assets(job["inputs"].values())
    out: dict[str, InputFile] = {}
    for role, asset_id in job["inputs"].items():
        a = assets.get(asset_id)
        if not a:
            raise ValueError(f"Input '{role}' is no longer available — please re-upload.")
        out[role] = InputFile(role=role, asset_id=asset_id, path=Path(a["path"]), kind=a["kind"], filename=a["filename"])
    return out


def _keep_master(result: PipelineResult, outdir: Path) -> PipelineResult:
    """Persist the pre-export render so re-exports don't re-run inference."""
    master = outdir / f"master{result.path.suffix}"
    if result.path != master:
        shutil.move(str(result.path), master)
    (outdir / "master.kind").write_text(f"{result.kind}\n{int(result.alpha)}\n{result.engine}")
    return PipelineResult(path=master, kind=result.kind, engine=result.engine, alpha=result.alpha)


def _load_master(store: Store, outputs: Path, job_id: str) -> PipelineResult:
    d = outputs / job_id
    masters = [p for p in d.glob("master.*") if p.suffix != ".kind"]
    if not masters:
        raise ValueError("Original render not found — it may have been deleted.")
    kind, alpha, engine = (d / "master.kind").read_text().split("\n")[:3]
    return PipelineResult(path=masters[0], kind=kind, alpha=alpha == "1", engine=engine)


def _res(path: Path, kind: str) -> str | None:
    try:
        from .media import probe

        return probe(path).resolution
    except Exception:
        return None


def _free_vram() -> None:
    try:
        import torch

        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:
        pass
