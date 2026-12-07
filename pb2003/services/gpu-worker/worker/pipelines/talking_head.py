"""Talking avatar / lip-sync.

Engines:
  • sadtalker — OpenTalker/SadTalker `inference.py --driven_audio --source_image` (3D-coefficient head motion)
  • wav2lip   — Rudrabha/Wav2Lip `inference.py --face --audio` (lip-region sync on any face video or image)
  • fallback  — still image (or video loop) muxed with the audio, so the job still completes on CPU-only boxes
"""

from __future__ import annotations

from pathlib import Path

from ..context import JobContext, PipelineResult
from ..engines import path, repo_python, resolve_engine
from ..media import first_frame, h264_args, probe, run_ffmpeg, run_logged, tqdm_fraction, to_wav
from .base import Pipeline


class TalkingHeadPipeline(Pipeline):
    tool = "talking-head"

    def stages(self, ctx: JobContext) -> dict[str, float]:
        return {"audio": 1, "generate": 10}

    def run(self, ctx: JobContext) -> PipelineResult:
        prog = ctx.progress
        requested = ctx.p("engine", "sadtalker")
        alt = ("wav2lip",) if requested == "sadtalker" else ("sadtalker",)
        engine = resolve_engine(requested, alternatives=alt)

        prog.stage("audio", "Preparing voice track")
        wav = to_wav(ctx.input("audio").path, ctx.tmp("voice.wav"))
        face = ctx.input("face")
        prog.update(1.0, engine=engine)

        prog.stage("generate", {"sadtalker": "SadTalker animating", "wav2lip": "Wav2Lip syncing"}.get(engine, "Muxing"))
        if engine == "sadtalker":
            out = self._sadtalker(ctx, face, wav)
        elif engine == "wav2lip":
            out = self._wav2lip(ctx, face, wav)
        else:
            out = self._fallback(ctx, face, wav)
        prog.update(1.0, resolution=probe(out).resolution)
        return PipelineResult(out, "video", engine)

    def _sadtalker(self, ctx: JobContext, face, wav: Path) -> Path:
        img = face.path if face.kind == "image" else first_frame(face.path, ctx.tmp("face.png"))
        result_dir = ctx.tmpdir("sadtalker")
        cmd = [
            repo_python("sadtalker"), "inference.py",
            "--driven_audio", wav, "--source_image", img, "--result_dir", result_dir,
            "--preprocess", "full", "--expression_scale", f"{float(ctx.p('expressionScale', 1.0)):.2f}",
        ]
        if ctx.p("still", False):
            cmd.append("--still")
        if ctx.p("enhanceFace", True):
            cmd += ["--enhancer", "gfpgan"]
        run_logged(cmd, cwd=path("sadtalker_repo"),
                   on_line=lambda l: (f := tqdm_fraction(l)) is not None and ctx.progress.update(f))
        vids = sorted(result_dir.rglob("*.mp4"), key=lambda p: p.stat().st_mtime)
        if not vids:
            raise RuntimeError("SadTalker produced no output")
        return vids[-1]

    def _wav2lip(self, ctx: JobContext, face, wav: Path) -> Path:
        repo = path("wav2lip_repo")
        out = ctx.tmp("wav2lip.mp4")
        cmd = [
            repo_python("wav2lip"), "inference.py",
            "--checkpoint_path", repo / "checkpoints" / "wav2lip_gan.pth",
            "--face", face.path, "--audio", wav, "--outfile", out,
            "--pads", "0", "15", "0", "0",
        ]
        if face.kind == "image":
            cmd += ["--static", "True"]
        run_logged(cmd, cwd=repo, on_line=lambda l: (f := tqdm_fraction(l)) is not None and ctx.progress.update(f))
        return out

    def _fallback(self, ctx: JobContext, face, wav: Path) -> Path:
        out = ctx.tmp("talk_fallback.mp4")
        dur = probe(wav).duration
        face_in = ["-loop", "1", "-i", face.path] if face.kind == "image" else ["-stream_loop", "-1", "-i", face.path]
        run_ffmpeg([*face_in, "-i", wav, "-map", "0:v:0", "-map", "1:a:0", "-t", dur,
                    "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", *h264_args(18), "-c:a", "aac", "-shortest", out],
                   duration=dur, on_progress=ctx.progress.update)
        return out
