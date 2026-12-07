"""AI Quality Enhancer — super-resolution, cleanup and frame interpolation.

Inspired by / wraps:
  • xinntao/Real-ESRGAN      — RealESRGANer (RRDBNet x2/x4) for image & per-frame video SR
  • k4yt3x/video2x           — optional C++/Vulkan engine (`video2x -p realesrgan|rife`)
  • hzwer/Practical-RIFE     — `inference_video.py --multi N` for 2×/4× FPS
  • wengjiyao/upscale-enhance — extract → upscale → reassemble with the *original* audio track
Fallback: FFmpeg lanczos + hqdn3d/deblock/unsharp and `minterpolate` motion-compensated interpolation.
"""

from __future__ import annotations

import os
import shutil
import time
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

from ..context import JobContext, PipelineResult
from ..engines import available, path, repo_python, resolve_engine, torch_device
from ..media import assemble_frames, even, extract_frames, mux_audio, run_ffmpeg, run_logged, tqdm_fraction, h264_args
from .base import Pipeline

MAX_H = {"1080p": 1080, "1440p": 1440, "2160p": 2160}


@lru_cache(maxsize=2)
def _realesrgan(scale: int):
    from basicsr.archs.rrdbnet_arch import RRDBNet
    from realesrgan import RealESRGANer

    native = 2 if scale == 2 and path("realesrgan_x2").exists() else 4
    model = RRDBNet(num_in_ch=3, num_out_ch=3, num_feat=64, num_block=23, num_grow_ch=32, scale=native)
    half = torch_device() == "cuda"
    return RealESRGANer(
        scale=native,
        model_path=str(path("realesrgan_x2" if native == 2 else "realesrgan_x4")),
        model=model,
        tile=int(os.getenv("REALESRGAN_TILE", "0")),  # set e.g. 400 on <12 GB GPUs
        tile_pad=10,
        pre_pad=0,
        half=half,
        device=torch_device(),
    )


@lru_cache(maxsize=1)
def _gfpgan(upsampler_scale: int):
    from gfpgan import GFPGANer

    return GFPGANer(model_path=str(path("gfpgan")), upscale=upsampler_scale, arch="clean",
                    channel_multiplier=2, bg_upsampler=None, device=torch_device())


def _clamp_scale(w: int, h: int, scale: int, max_h: int) -> float:
    return min(float(scale), max_h / max(h, 1), (max_h * 16 / 9) / max(w, 1)) if scale > 1 else 1.0


def preclean(img: np.ndarray, denoise: float, low_light: bool) -> np.ndarray:
    if low_light:
        lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
        l, a, b = cv2.split(lab)
        l = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(l)
        img = cv2.cvtColor(cv2.merge((l, a, b)), cv2.COLOR_LAB2BGR)
        img = np.clip(255 * (img / 255.0) ** 0.85, 0, 255).astype(np.uint8)
    if denoise > 0.05:
        h = 3 + denoise * 9
        img = cv2.fastNlMeansDenoisingColored(img, None, h, h, 7, 21)
    return img


def sharpen(img: np.ndarray, amount: float) -> np.ndarray:
    if amount <= 0.01:
        return img
    blur = cv2.GaussianBlur(img, (0, 0), 1.2)
    return cv2.addWeighted(img, 1 + amount, blur, -amount, 0)


class EnhancePipeline(Pipeline):
    tool = "enhance"

    def stages(self, ctx: JobContext) -> dict[str, float]:
        src = ctx.input("media")
        if src.kind == "image":
            return {"clean": 1, "upscale": 6}
        st = {"clean": 1, "extract": 1, "upscale": 10, "assemble": 1}
        if ctx.p("scale", 2) == 1:
            st = {"clean": 1}
        if ctx.p("interpolate", 1) > 1:
            st["interpolate"] = 5
        return st

    # ───────────────────────── image ─────────────────────────
    def run(self, ctx: JobContext) -> PipelineResult:
        src = ctx.input("media")
        return self._image(ctx, src.path) if src.kind == "image" else self._video(ctx, src)

    def _image(self, ctx: JobContext, src: Path) -> PipelineResult:
        prog = ctx.progress
        scale = int(ctx.p("scale", 2))
        engine = resolve_engine("realesrgan") if ctx.p("engine") != "fallback" else "fallback"

        prog.stage("clean", "Denoising & restoring")
        img = cv2.imread(str(src), cv2.IMREAD_UNCHANGED)
        alpha = img[:, :, 3] if img.ndim == 3 and img.shape[2] == 4 else None
        bgr = img[:, :, :3] if img.ndim == 3 else cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
        if ctx.p("deArtifact", True):
            bgr = cv2.bilateralFilter(bgr, 5, 30, 30)
        bgr = preclean(bgr, float(ctx.p("denoise", 0.3)), bool(ctx.p("lowLight", False)))

        prog.stage("upscale", f"Upscaling ×{scale}")
        h, w = bgr.shape[:2]
        outscale = _clamp_scale(w, h, scale, MAX_H[ctx.p("maxResolution", "2160p")])
        prog.update(0.1, resolution=f"{w}×{h}", engine=engine)
        if engine == "realesrgan" and outscale > 1:
            out, _ = _realesrgan(scale).enhance(bgr, outscale=outscale)
        else:
            out = cv2.resize(bgr, (even(w * outscale), even(h * outscale)), interpolation=cv2.INTER_LANCZOS4)
            out = cv2.detailEnhance(out, sigma_s=6, sigma_r=0.12) if outscale > 1 else out
        if ctx.p("faceEnhance") and available("gfpgan"):
            prog.update(0.8, engine=f"{engine}+gfpgan")
            _, _, out = _gfpgan(1).enhance(out, has_aligned=False, only_center_face=False, paste_back=True)
        out = sharpen(out, float(ctx.p("sharpen", 0.25)))
        if alpha is not None:
            a = cv2.resize(alpha, (out.shape[1], out.shape[0]), interpolation=cv2.INTER_LANCZOS4)
            out = np.dstack([out, a])
        dst = ctx.tmp("enhanced.png")
        cv2.imwrite(str(dst), out)
        prog.update(1.0, resolution=f"{out.shape[1]}×{out.shape[0]}")
        return PipelineResult(dst, "image", engine, alpha=alpha is not None)

    # ───────────────────────── video ─────────────────────────
    def _video(self, ctx: JobContext, src) -> PipelineResult:
        prog = ctx.progress
        info = src.info
        scale = int(ctx.p("scale", 2))
        multi = int(ctx.p("interpolate", 1))
        requested = ctx.p("engine", "realesrgan")
        engine = resolve_engine(requested, alternatives=("realesrgan", "video2x"))
        outscale = _clamp_scale(info.width, info.height, scale, MAX_H[ctx.p("maxResolution", "2160p")])

        # 1) Pre-clean in FFmpeg (fast, GPU-free): denoise / deblock / low-light lift
        prog.stage("clean", "Cleaning compression artifacts")
        filters = []
        if ctx.p("deArtifact", True):
            filters.append("deblock=filter=strong:block=8")
        if (d := float(ctx.p("denoise", 0.3))) > 0.05:
            filters.append(f"hqdn3d={2 + d * 6:.1f}:{1.5 + d * 4:.1f}:{3 + d * 6:.1f}:{2 + d * 5:.1f}")
        if ctx.p("lowLight"):
            filters.append("eq=gamma=1.18:brightness=0.025:saturation=1.06")
        current = src.path
        if filters:
            current = ctx.tmp("clean.mp4")
            run_ffmpeg(["-i", src.path, "-map", "0:v:0", "-map", "0:a?", "-vf", ",".join(filters), *h264_args(14),
                        "-c:a", "copy", current], duration=info.duration, on_progress=prog.update)

        # 2) Super-resolution
        if scale > 1:
            if engine == "video2x":
                current = self._video2x(ctx, current, scale=scale)
            elif engine == "realesrgan":
                current = self._realesrgan_video(ctx, current, src.path, outscale, info)
            else:
                prog.stage("upscale", f"Upscaling ×{scale} (lanczos)")
                out = ctx.tmp("upscaled.mp4")
                sh = float(ctx.p("sharpen", 0.25))
                run_ffmpeg(["-i", current, "-map", "0:v:0", "-map", "0:a?",
                            "-vf", f"scale={even(info.width * outscale)}:{even(info.height * outscale)}:flags=lanczos,"
                                   f"unsharp=5:5:{0.4 + sh * 1.2:.2f}:3:3:0",
                            *h264_args(16), "-c:a", "copy", out], duration=info.duration, on_progress=prog.update)
                current = out

        # 3) Frame interpolation
        if multi > 1:
            current = self._interpolate(ctx, current, src.path, multi, info.fps)

        prog.update(1.0, engine=engine)
        return PipelineResult(current, "video", engine)

    def _realesrgan_video(self, ctx: JobContext, src: Path, original: Path, outscale: float, info) -> Path:
        prog = ctx.progress
        prog.stage("extract", "Extracting frames")
        frames = ctx.tmpdir("frames")
        n = extract_frames(src, frames, info=info, on_progress=prog.update)

        prog.stage("upscale", f"Real-ESRGAN ×{outscale:.2g}")
        up = ctx.tmpdir("frames_up")
        model = _realesrgan(int(ctx.p("scale", 2)))
        face = _gfpgan(1) if ctx.p("faceEnhance") and available("gfpgan") else None
        sh = float(ctx.p("sharpen", 0.25))
        t0 = time.monotonic()
        files = sorted(frames.glob("*.png"))
        for i, f in enumerate(files, 1):
            img = cv2.imread(str(f))
            out, _ = model.enhance(img, outscale=outscale)
            if face is not None:
                _, _, out = face.enhance(out, has_aligned=False, only_center_face=False, paste_back=True)
            cv2.imwrite(str(up / f.name), sharpen(out, sh))
            f.unlink()  # keep disk usage bounded on long clips
            prog.frames(i, n, t0)
            if i == 1:
                prog.update(i / n, resolution=f"{out.shape[1]}×{out.shape[0]}")

        prog.stage("assemble", "Re-encoding with original audio")
        out = ctx.tmp("upscaled.mp4")
        assemble_frames(up, out, fps=info.fps or 30, audio_from=original, total_frames=n, on_progress=prog.update)
        shutil.rmtree(up, ignore_errors=True)
        return out

    def _video2x(self, ctx: JobContext, src: Path, *, scale: int) -> Path:
        prog = ctx.progress
        prog.stage("upscale", f"video2x Real-ESRGAN ×{scale}")
        out = ctx.tmp("upscaled.mp4")
        run_logged(
            [os.getenv("VIDEO2X_BIN", "video2x"), "-i", src, "-o", out, "-p", "realesrgan", "-s", scale,
             "--realesrgan-model", "realesrgan-plus"],
            on_line=lambda l: (f := tqdm_fraction(l)) is not None and prog.update(f),
        )
        return out

    def _interpolate(self, ctx: JobContext, src: Path, original: Path, multi: int, src_fps: float) -> Path:
        prog = ctx.progress
        target_fps = (src_fps or 30) * multi
        engine = resolve_engine(ctx.p("interpolationEngine", "rife"))
        prog.stage("interpolate", f"Interpolating → {target_fps:.0f} fps ({engine.upper()})")
        out = ctx.tmp("interpolated.mp4")
        if engine == "rife":
            repo = path("rife_repo")
            raw = ctx.tmp("rife_raw.mp4")
            run_logged(
                [repo_python("rife"), "inference_video.py", f"--multi={multi}", f"--video={src}", f"--output={raw}"],
                cwd=repo,
                on_line=lambda l: (f := tqdm_fraction(l)) is not None and prog.update(f),
            )
            mux_audio(raw, original, out)  # RIFE drops/reorders audio on some builds — re-attach the source track
        else:
            run_ffmpeg(
                ["-i", src, "-map", "0:v:0", "-map", "0:a?",
                 "-vf", f"minterpolate=fps={target_fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1",
                 *h264_args(16), "-c:a", "copy", out],
                duration=ctx.input("media").info.duration, on_progress=prog.update,
            )
        prog.update(1.0)
        return out
