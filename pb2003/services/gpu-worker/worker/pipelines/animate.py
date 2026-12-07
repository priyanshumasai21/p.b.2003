"""Image → Video.

Engines:
  • wan2.1       — Wan-Video/Wan2.1 `generate.py --task i2v-14B` (prompt-driven generative motion)
                   (ComfyUI users: kijai/ComfyUI-WanVideoWrapper exposes the same model as nodes —
                    swap this subprocess for a ComfyUI API call if you run a ComfyUI backend)
  • liveportrait — KlingAIResearch/LivePortrait `inference.py -s <img> -d <driving>` (expression & pose transfer;
                   motion presets map to bundled driving clips/templates)
  • fallback     — FFmpeg `zoompan` camera moves (zoom-in / pan / parallax / gentle breathing)
"""

from __future__ import annotations

import os
import random
from pathlib import Path

from ..context import JobContext, PipelineResult
from ..engines import path, repo_python, resolve_engine
from ..media import even, h264_args, probe, run_ffmpeg, run_logged, tqdm_fraction
from .base import Pipeline

# LivePortrait ships example driving clips / motion templates in assets/examples/driving/.
# Override with LIVEPORTRAIT_PRESET_<NAME>=/path/to/clip.mp4
LIVEPORTRAIT_PRESETS = {
    "subtle-smile": "assets/examples/driving/d6.mp4",
    "nod": "assets/examples/driving/d3.mp4",
    "talk": "assets/examples/driving/d0.mp4",
    "wink": "assets/examples/driving/d9.mp4",
}
CAMERA_PRESETS = {"zoom-in", "pan", "parallax"}

WAN_SIZES = {"480p": "832*480", "720p": "1280*720"}


class AnimatePipeline(Pipeline):
    tool = "animate"

    def _engine(self, ctx: JobContext) -> str:
        preset = ctx.p("motionPreset", "subtle-smile")
        requested = ctx.p("engine", "liveportrait")
        if preset in CAMERA_PRESETS and requested == "liveportrait" and not ctx.optional("driving"):
            return "fallback"  # camera moves are an FFmpeg job, not a face-reenactment job
        return resolve_engine(requested, alternatives=("liveportrait",) if requested == "wan2.1" else ())

    def stages(self, ctx: JobContext) -> dict[str, float]:
        return {"prepare": 1, "generate": 12, "finish": 1}

    def run(self, ctx: JobContext) -> PipelineResult:
        engine = self._engine(ctx)
        ctx.progress.stage("prepare", f"Preparing ({engine})")
        ctx.progress.update(0.5, engine=engine)
        if engine == "wan2.1":
            out = self._wan(ctx)
        elif engine == "liveportrait":
            out = self._liveportrait(ctx)
        else:
            out = self._camera(ctx)
        ctx.progress.stage("finish", "Finalising")
        info = probe(out)
        ctx.progress.update(1.0, resolution=info.resolution, engine=engine)
        return PipelineResult(out, "video", engine)

    # ───────── Wan 2.1 I2V ─────────
    def _wan(self, ctx: JobContext) -> Path:
        prog = ctx.progress
        prog.stage("generate", "Wan 2.1 diffusion sampling")
        seconds = max(1.0, min(float(ctx.p("durationSeconds", 5)), 10.0))
        frame_num = int(seconds * 16) // 4 * 4 + 1  # Wan expects 4n+1 frames @16 fps
        out = ctx.tmp("wan.mp4")
        cmd = [
            repo_python("wan"), "generate.py",
            "--task", "i2v-14B",
            "--size", WAN_SIZES.get(ctx.p("resolution", "480p"), "832*480"),
            "--ckpt_dir", path("wan_ckpt"),
            "--image", ctx.input("image").path,
            "--prompt", ctx.p("prompt") or "natural subtle motion, cinematic, high quality",
            "--frame_num", frame_num,
            "--base_seed", int(ctx.p("seed") or random.randint(0, 2**31 - 1)),
            "--save_file", out,
        ]
        if os.getenv("WAN_LOW_VRAM", "1") == "1":
            cmd += ["--offload_model", "True", "--t5_cpu"]
        run_logged(cmd, cwd=path("wan_repo"),
                   on_line=lambda l: (f := tqdm_fraction(l)) is not None and prog.update(f))
        return out

    # ───────── LivePortrait ─────────
    def _liveportrait(self, ctx: JobContext) -> Path:
        prog = ctx.progress
        repo = path("liveportrait_repo")
        driving = ctx.optional("driving")
        preset = ctx.p("motionPreset", "subtle-smile")
        if driving:
            drive_path = driving.path
        else:
            drive_path = Path(os.getenv(f"LIVEPORTRAIT_PRESET_{preset.upper().replace('-', '_')}",
                                        repo / LIVEPORTRAIT_PRESETS.get(preset, LIVEPORTRAIT_PRESETS["subtle-smile"])))
            if not drive_path.exists():
                raise ValueError(f"LivePortrait driving template for '{preset}' not found at {drive_path}")

        prog.stage("generate", "LivePortrait expression transfer")
        out_dir = ctx.tmpdir("liveportrait")
        run_logged(
            [repo_python("liveportrait"), "inference.py", "-s", ctx.input("image").path, "-d", drive_path,
             "-o", out_dir],
            cwd=repo,
            on_line=lambda l: (f := tqdm_fraction(l)) is not None and prog.update(f),
        )
        results = [p for p in out_dir.glob("*.mp4") if "_concat" not in p.stem]
        if not results:
            raise RuntimeError("LivePortrait produced no output")
        out = results[0]
        # Trim to requested length (driving clips can be longer)
        seconds = float(ctx.p("durationSeconds", 5))
        if probe(out).duration > seconds + 0.2:
            trimmed = ctx.tmp("liveportrait_trim.mp4")
            run_ffmpeg(["-i", out, "-t", seconds, *h264_args(16), "-c:a", "copy", trimmed])
            out = trimmed
        return out

    # ───────── FFmpeg camera-motion fallback ─────────
    def _camera(self, ctx: JobContext) -> Path:
        prog = ctx.progress
        prog.stage("generate", "Rendering camera motion")
        src = ctx.input("image")
        info = src.info
        fps = 30
        seconds = max(1.0, min(float(ctx.p("durationSeconds", 5)), 20.0))
        d = int(seconds * fps)
        target_h = 720 if ctx.p("resolution") == "720p" else 480
        ar = info.width / max(info.height, 1)
        ow, oh = even(target_h * ar), even(target_h)
        preset = ctx.p("motionPreset", "zoom-in")
        # zoompan jitters on small sources — supersample first
        pre = f"scale={ow * 4}:{oh * 4}:flags=lanczos"
        zp = {
            "zoom-in": f"z='min(1+0.25*on/{d},1.25)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'",
            "pan": f"z=1.18:x='(iw-iw/zoom)*on/{d}':y='ih/2-(ih/zoom/2)'",
            "parallax": f"z='1.12+0.06*sin(2*PI*on/{d})':x='iw/2-(iw/zoom/2)+iw*0.03*sin(2*PI*on/{d})':"
                        f"y='ih/2-(ih/zoom/2)+ih*0.015*cos(2*PI*on/{d})'",
        }.get(preset, f"z='1.04+0.03*sin(2*PI*on/{d})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'")  # gentle breathing
        out = ctx.tmp("camera.mp4")
        run_ffmpeg(
            ["-loop", "1", "-i", src.path, "-t", seconds,
             "-vf", f"{pre},zoompan={zp}:d={d}:s={ow}x{oh}:fps={fps},format=yuv420p",
             *h264_args(17), "-r", fps, out],
            duration=seconds, on_progress=prog.update,
        )
        return out
