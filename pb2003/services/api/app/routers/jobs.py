from __future__ import annotations

from typing import Any

from celery import Celery
from fastapi import APIRouter, Depends, HTTPException

from pb_common.jobs import TERMINAL, Store, new_id, public_job
from pb_common.settings import get_settings
from pb_common.tools import PRIMARY_ROLE, TOOL_INPUTS, base_role

from ..deps import client_id, get_celery, get_store
from ..schemas import CreateBatchRequest, CreateJobRequest, ExportOptions

router = APIRouter(prefix="/api/v1", tags=["jobs"])

TASK_NAME = "pb.run_job"


def _validate(tool: str, inputs: dict[str, str], params: dict[str, Any], store: Store) -> dict[str, Any]:
    spec = TOOL_INPUTS[tool]
    unknown = {base_role(r) for r in inputs} - set(spec)
    if unknown:
        raise HTTPException(422, f"Unknown input role(s) for {tool}: {', '.join(sorted(unknown))}")

    missing = [r for r, cfg in spec.items() if not cfg["optional"] and not any(base_role(k) == r for k in inputs)]
    if missing:
        raise HTTPException(422, f"Missing required input(s): {', '.join(missing)}")

    extra_ids: list[str] = []
    if tool == "overlay":
        extra_ids = [layer.get("assetId", "") for layer in params.get("layers", [])]
    if tool == "face-swap" and params.get("mode") == "map":
        extra_ids = [m.get("sourceAssetId", "") for m in params.get("faceMap") or []]
    if tool == "bg-remove" and params.get("backgroundAssetId"):
        extra_ids = [params["backgroundAssetId"]]

    assets = store.get_assets([*inputs.values(), *extra_ids])
    for role, asset_id in inputs.items():
        asset = assets.get(asset_id)
        if not asset:
            raise HTTPException(404, f"Asset not found for '{role}': {asset_id}")
        if asset["kind"] not in spec[base_role(role)]["accepts"]:
            raise HTTPException(422, f"'{role}' does not accept {asset['kind']} files")
    for asset_id in extra_ids:
        if not assets.get(asset_id):
            raise HTTPException(404, f"Asset referenced in params not found: {asset_id}")

    # ── Face swap safeguards ──
    if tool == "face-swap":
        s = get_settings()
        if s.face_swap_require_consent and params.get("consent") is not True:
            raise HTTPException(
                422,
                "Face swap requires confirming you have consent from every person whose face is used.",
            )
        if s.face_swap_force_watermark:
            params["watermark"] = True
        params.setdefault("watermark", True)

    primary = inputs.get(PRIMARY_ROLE[tool]) or next(
        (v for k, v in inputs.items() if base_role(k) == PRIMARY_ROLE[tool]), None
    )
    return {"original_url": assets[primary]["url"] if primary and assets.get(primary) else None}


def _enqueue(celery: Celery, job: dict[str, Any]) -> None:
    celery.send_task(TASK_NAME, args=[job["id"]], task_id=job["id"], queue="gpu")


@router.post("/jobs", status_code=201)
def create_job(
    req: CreateJobRequest,
    store: Store = Depends(get_store),
    celery: Celery = Depends(get_celery),
    client: str = Depends(client_id),
):
    params = dict(req.params)
    ctx = _validate(req.tool, req.inputs, params, store)
    job = store.create_job(
        tool=req.tool,
        inputs=req.inputs,
        params=params,
        export=req.export.model_dump(),
        client_id=client,
        original_url=ctx["original_url"],
    )
    _enqueue(celery, job)
    return public_job(job)


@router.post("/batches", status_code=201)
def create_batch(
    req: CreateBatchRequest,
    store: Store = Depends(get_store),
    celery: Celery = Depends(get_celery),
    client: str = Depends(client_id),
):
    batch_id = new_id("bat")
    # validate everything up-front so a bad item doesn't leave a half-queued batch
    prepared = []
    for item in req.items:
        params = dict(req.params)
        prepared.append((item, params, _validate(req.tool, item, params, store)))
    jobs = []
    for item, params, ctx in prepared:
        job = store.create_job(
            tool=req.tool,
            inputs=item,
            params=params,
            export=req.export.model_dump(),
            client_id=client,
            original_url=ctx["original_url"],
            batch_id=batch_id,
        )
        _enqueue(celery, job)
        jobs.append(public_job(job))
    return {"batchId": batch_id, "jobs": jobs}


@router.get("/jobs/{job_id}")
def get_job(job_id: str, store: Store = Depends(get_store)):
    job = store.get_job(job_id)
    if not job:
        raise HTTPException(404, "Job not found")
    return public_job(job)


@router.delete("/jobs/{job_id}")
def cancel_job(job_id: str, store: Store = Depends(get_store), celery: Celery = Depends(get_celery)):
    job = store.get_job(job_id)
    if not job:
        raise HTTPException(404, "Job not found")
    if job["status"] in TERMINAL:
        return public_job(job)
    celery.control.revoke(job_id, terminate=job["status"] == "running", signal="SIGTERM")
    job = store.update_job(job_id, event="done", status="cancelled", stage="Cancelled")
    return public_job(job)


@router.post("/jobs/{job_id}/export", status_code=201)
def reexport(
    job_id: str,
    exp: ExportOptions,
    store: Store = Depends(get_store),
    celery: Celery = Depends(get_celery),
    client: str = Depends(client_id),
):
    """Re-encode a finished job's master render into a new format/resolution without re-running inference."""
    src = store.get_job(job_id)
    if not src or src["status"] != "succeeded":
        raise HTTPException(409, "Only completed jobs can be re-exported")
    job = store.create_job(
        tool=src["tool"],
        inputs=src["inputs"],
        params={**src["params"], "_reexportFrom": job_id},
        export=exp.model_dump(),
        client_id=client,
        original_url=src.get("originalUrl"),
    )
    _enqueue(celery, job)
    return public_job(job)
