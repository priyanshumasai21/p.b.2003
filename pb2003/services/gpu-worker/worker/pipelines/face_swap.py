"""AI Face Swap + Face Restoration.

Inspired by / wraps:
  • haofanwang/inswapper & s0md3v/sd-webui-roop — InsightFace `buffalo_l` analysis + `inswapper_128.onnx`
  • facefusion/facefusion — frame-wise swap → restore → blend pipeline, multi-face reference mapping
  • sczhou/CodeFormer    — `inference_codeformer.py -w <fidelity>` (fidelity slider)
  • TencentARC/GFPGAN    — in-process GFPGANer with `weight=<fidelity>` blending

Safety: the API rejects jobs without explicit consent; we re-check here (defense in depth),
and the export step burns in an "AI-generated" disclosure + metadata when the watermark toggle is on.
"""

from __future__ import annotations

import time
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

from pb_common.settings import get_settings

from ..context import JobContext, PipelineResult
from ..engines import EngineUnavailable, available, models_dir, ort_providers, path, repo_python, resolve_engine, torch_device
from ..media import assemble_frames, run_logged, tqdm_fraction
from .base import Pipeline


@lru_cache(maxsize=1)
def _analyser():
    from insightface.app import FaceAnalysis

    app = FaceAnalysis(name="buffalo_l", root=str(models_dir() / "insightface"), providers=ort_providers())
    app.prepare(ctx_id=0 if "CUDAExecutionProvider" in ort_providers() else -1, det_size=(640, 640))
    return app


@lru_cache(maxsize=1)
def _swapper():
    import insightface

    return insightface.model_zoo.get_model(str(path("inswapper")), providers=ort_providers())


@lru_cache(maxsize=1)
def _gfpgan():
    from gfpgan import GFPGANer

    return GFPGANer(model_path=str(path("gfpgan")), upscale=1, arch="clean", channel_multiplier=2,
                    bg_upsampler=None, device=torch_device())


def _largest(faces):
    return max(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))


def _left_to_right(faces):
    return sorted(faces, key=lambda f: f.bbox[0])


class FaceSwapPipeline(Pipeline):
    tool = "face-swap"

    def stages(self, ctx: JobContext) -> dict[str, float]:
        video = ctx.input("target").kind == "video"
        restore = ctx.p("restore", "codeformer") != "none"
        return {"analyse": 1, "swap": 8 if video else 2, **({"restore": 6 if video else 2} if restore else {}),
                **({"assemble": 1} if video else {})}

    def run(self, ctx: JobContext) -> PipelineResult:
        s = get_settings()
        if s.face_swap_require_consent and ctx.p("consent") is not True:
            raise ValueError("Consent confirmation is required for face swap.")
        if not available("inswapper"):
            raise EngineUnavailable(
                "Face swap needs InsightFace and inswapper_128.onnx in /models/insightface/models — see README › Models."
            )

        prog = ctx.progress
        prog.stage("analyse", "Detecting faces")
        sources = self._source_faces(ctx)
        target = ctx.input("target")

        if target.kind == "image":
            img = cv2.imread(str(target.path))
            prog.stage("swap", "Swapping")
            swapped = self._swap_frame(img, sources, ctx.p("mode", "single"))
            frames_dir = ctx.tmpdir("swapped")
            cv2.imwrite(str(frames_dir / "00000001.png"), swapped)
            prog.update(1.0, resolution=f"{img.shape[1]}×{img.shape[0]}")
            restored_dir, engine = self._restore(ctx, frames_dir, 1)
            out = next(restored_dir.glob("*.png"))
            return PipelineResult(out, "image", engine)

        # video: decode → swap per frame → PNG frames → restore → reassemble with original audio
        info = target.info
        prog.stage("swap", "Swapping faces frame-by-frame")
        frames_dir = ctx.tmpdir("swapped")
        cap = cv2.VideoCapture(str(target.path))
        total = info.frames or int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        t0, i = time.monotonic(), 0
        mode = ctx.p("mode", "single")
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            i += 1
            cv2.imwrite(str(frames_dir / f"{i:08d}.png"), self._swap_frame(frame, sources, mode))
            prog.frames(i, total, t0)
        cap.release()
        if i == 0:
            raise ValueError("Could not decode any frames from the target video.")
        prog.update(1.0, resolution=info.resolution)

        restored_dir, engine = self._restore(ctx, frames_dir, i)
        prog.stage("assemble", "Encoding with original audio")
        out = ctx.tmp("swapped.mp4")
        assemble_frames(restored_dir, out, fps=info.fps or 30, audio_from=target.path, total_frames=i,
                        on_progress=prog.update)
        return PipelineResult(out, "video", engine)

    # ───────── analysis ─────────
    def _source_faces(self, ctx: JobContext) -> dict[str, object]:
        """Returns {'default': face} or {'0': face, '1': face, …} for map mode (target index → source face)."""
        app = _analyser()

        def face_of(p: Path):
            faces = app.get(cv2.imread(str(p)))
            if not faces:
                raise ValueError(f"No face found in source image '{p.name}'. Use a clear, front-facing photo.")
            return _largest(faces)

        if ctx.p("mode") == "map" and ctx.p("faceMap"):
            return {str(m["targetIndex"]): face_of(ctx.asset_path(m["sourceAssetId"])) for m in ctx.p("faceMap")}
        return {"default": face_of(ctx.inputs_for("source")[0].path)}

    def _swap_frame(self, frame: np.ndarray, sources: dict, mode: str) -> np.ndarray:
        faces = _analyser().get(frame)
        if not faces:
            return frame
        swapper = _swapper()
        out = frame
        if mode == "single":
            out = swapper.get(out, _largest(faces), sources["default"], paste_back=True)
        elif mode == "all":
            for f in faces:
                out = swapper.get(out, f, sources["default"], paste_back=True)
        else:  # map: index faces left→right
            for idx, f in enumerate(_left_to_right(faces)):
                src = sources.get(str(idx))
                if src is not None:
                    out = swapper.get(out, f, src, paste_back=True)
        return out

    # ───────── restoration (fidelity slider) ─────────
    def _restore(self, ctx: JobContext, frames_dir: Path, n: int) -> tuple[Path, str]:
        requested = ctx.p("restore", "codeformer")
        fidelity = float(ctx.p("fidelity", 0.7))
        if requested == "none":
            return frames_dir, "inswapper"
        engine = resolve_engine(requested, alternatives=("codeformer", "gfpgan"), fallback="none")
        prog = ctx.progress
        prog.stage("restore", f"Restoring faces ({engine}, fidelity {fidelity:.2f})")

        if engine == "codeformer":
            out_root = ctx.tmpdir("codeformer")
            run_logged(
                [repo_python("codeformer"), "inference_codeformer.py", "-w", f"{fidelity:.2f}",
                 "--input_path", frames_dir, "--output_path", out_root, "--face_upsample"],
                cwd=path("codeformer_repo"),
                on_line=lambda l: (f := tqdm_fraction(l)) is not None and prog.update(f),
            )
            # CodeFormer writes <out>/final_results/<name>.png, keeping our zero-padded frame names
            return out_root / "final_results", "inswapper+codeformer"

        if engine == "gfpgan":
            restorer = _gfpgan()
            out_dir = ctx.tmpdir("gfpgan")
            t0 = time.monotonic()
            for i, f in enumerate(sorted(frames_dir.glob("*.png")), 1):
                img = cv2.imread(str(f))
                _, _, restored = restorer.enhance(img, has_aligned=False, only_center_face=False,
                                                  paste_back=True, weight=fidelity)
                cv2.imwrite(str(out_dir / f.name), restored if restored is not None else img)
                prog.frames(i, n, t0)
            return out_dir, "inswapper+gfpgan"

        prog.update(1.0)
        return frames_dir, "inswapper"
