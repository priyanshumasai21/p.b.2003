"""Smart Editor — chained, non-destructive operations, each a single FFmpeg pass.

Ops: trim · aspect (crop | pad | blur-pad for Reels/Shorts) · audio-denoise (afftdn spectral gate)
     · captions (faster-whisper → SRT/ASS, burned-in or soft mov_text) · remove-region (delogo inpaint)
"""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from ..context import JobContext, PipelineResult
from ..engines import available, cuda_available
from ..media import FONT, even, h264_args, probe, run_ffmpeg
from .base import Pipeline

ASPECTS = {"16:9": (16, 9), "9:16": (9, 16), "1:1": (1, 1), "4:5": (4, 5)}


@lru_cache(maxsize=1)
def _whisper():
    from faster_whisper import WhisperModel

    gpu = cuda_available()
    return WhisperModel(os.getenv("WHISPER_MODEL", "small"), device="cuda" if gpu else "cpu",
                        compute_type="float16" if gpu else "int8")


def _ts(t: float, ass: bool = False) -> str:
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    if ass:
        return f"{int(h)}:{int(m):02d}:{s:05.2f}"
    return f"{int(h):02d}:{int(m):02d}:{int(s):02d},{int((s % 1) * 1000):03d}"


class EditorPipeline(Pipeline):
    tool = "editor"

    def stages(self, ctx: JobContext) -> dict[str, float]:
        ops = ctx.p("ops", [])
        return {f"op{i}": (4 if o.get("op") == "captions" else 1) for i, o in enumerate(ops)} or {"noop": 1}

    def run(self, ctx: JobContext) -> PipelineResult:
        current = ctx.input("video").path
        ops = ctx.p("ops", [])
        for i, op in enumerate(ops):
            kind = op.get("op")
            handler = getattr(self, f"_op_{kind.replace('-', '_')}", None) if kind else None
            if handler is None:
                raise ValueError(f"Unknown editor operation: {kind}")
            ctx.progress.stage(f"op{i}", {
                "trim": "Trimming", "aspect": f"Reframing to {op.get('ratio')}", "audio-denoise": "Cleaning audio",
                "captions": "Transcribing captions", "remove-region": "Erasing object",
            }.get(kind, kind))
            current = handler(ctx, current, op, ctx.tmp(f"edit_{i}.mp4"))
        info = probe(current)
        ctx.progress.update(1.0, resolution=info.resolution, engine="ffmpeg")
        return PipelineResult(current, "video", "ffmpeg")

    # ───────── ops ─────────
    def _op_trim(self, ctx, src: Path, op: dict, out: Path) -> Path:
        start, end = float(op.get("start", 0)), float(op.get("end", 0))
        if end <= start:
            raise ValueError("Trim end must be after start")
        run_ffmpeg(["-ss", f"{start:.3f}", "-to", f"{end:.3f}", "-i", src, "-map", "0:v:0", "-map", "0:a?",
                    *h264_args(17), "-c:a", "aac", "-b:a", "192k", out],
                   duration=end - start, on_progress=ctx.progress.update)
        return out

    def _op_aspect(self, ctx, src: Path, op: dict, out: Path) -> Path:
        info = probe(src)
        aw, ah = ASPECTS.get(op.get("ratio", "9:16"), (9, 16))
        # Output long edge follows the source's long edge (1080×1920 for a 1080p source → 9:16)
        long_edge = max(info.width, info.height)
        if aw >= ah:
            W, H = even(long_edge), even(long_edge * ah / aw)
        else:
            W, H = even(long_edge * aw / ah), even(long_edge)
        mode = op.get("mode", "blur-pad")
        if mode == "crop":
            vf = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}"
            args = ["-vf", vf]
        elif mode == "pad":
            vf = f"scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=0x07090E"
            args = ["-vf", vf]
        else:  # blur-pad — blurred fill behind the letterboxed frame
            fc = (f"[0:v]split[a][b];"
                  f"[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=24:2,eq=brightness=-0.08[bg];"
                  f"[b]scale={W}:{H}:force_original_aspect_ratio=decrease[fg];"
                  f"[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]")
            args = ["-filter_complex", fc, "-map", "[v]"]
        if mode != "blur-pad":
            args = ["-map", "0:v:0", *args]
        run_ffmpeg(["-i", src, *args, "-map", "0:a?", *h264_args(17), "-c:a", "copy", out],
                   duration=info.duration, on_progress=ctx.progress.update)
        return out

    def _op_audio_denoise(self, ctx, src: Path, op: dict, out: Path) -> Path:
        info = probe(src)
        if not info.has_audio:
            return src
        strength = max(0.0, min(float(op.get("strength", 0.5)), 1.0))
        af = f"highpass=f=70,afftdn=nr={8 + strength * 30:.1f}:nf=-30:tn=1,lowpass=f=16000,loudnorm=I=-16:TP=-1.5:LRA=11"
        run_ffmpeg(["-i", src, "-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy", "-af", af, "-c:a", "aac", "-b:a", "192k", out],
                   duration=info.duration, on_progress=ctx.progress.update)
        return out

    def _op_captions(self, ctx, src: Path, op: dict, out: Path) -> Path:
        if not available("whisper"):
            raise ValueError("Auto-captions need faster-whisper installed on the worker.")
        info = probe(src)
        if not info.has_audio:
            raise ValueError("This video has no audio track to caption.")
        style = op.get("style", "clean")
        segments, _ = _whisper().transcribe(str(src), language=op.get("language") or None, vad_filter=True,
                                            word_timestamps=style == "karaoke")
        segs = []
        for s in segments:
            segs.append(s)
            ctx.progress.update(min(0.7, s.end / max(info.duration, 1) * 0.7))
        if not segs:
            raise ValueError("No speech detected for captions.")

        if style == "karaoke":
            sub = self._write_ass(ctx.tmp("captions.ass"), segs, info.width, info.height)
        else:
            sub = ctx.tmp("captions.srt")
            sub.write_text("\n".join(
                f"{i}\n{_ts(s.start)} --> {_ts(s.end)}\n{s.text.strip()}\n" for i, s in enumerate(segs, 1)
            ), encoding="utf-8")

        def prog(f: float) -> None:
            ctx.progress.update(0.7 + 0.3 * f)

        if op.get("burnIn", True):
            # SRT is rendered on libass' default 288-line canvas, so sizes are resolution-independent
            force = (f"FontName=DejaVu Sans,FontSize={22 if style == 'bold' else 17},PrimaryColour=&H00FFFFFF,"
                     f"OutlineColour=&H00000000,BorderStyle=1,Outline={2.5 if style == 'bold' else 1.6},Shadow=0,"
                     f"MarginV=22,Bold={1 if style == 'bold' else 0}")
            vf = f"subtitles={sub}" + (f":force_style='{force}'" if sub.suffix == ".srt" else "") + f":fontsdir={Path(FONT).parent}"
            run_ffmpeg(["-i", src, "-map", "0:v:0", "-map", "0:a?", "-vf", vf, *h264_args(17), "-c:a", "copy", out],
                       duration=info.duration, on_progress=prog)
        else:
            run_ffmpeg(["-i", src, "-i", sub, "-map", "0:v", "-map", "0:a?", "-map", "1:0", "-c:v", "copy", "-c:a", "copy",
                        "-c:s", "mov_text", "-metadata:s:s:0", "language=" + (op.get("language") or "und"), out])
        return out

    def _write_ass(self, path: Path, segs, w: int, h: int) -> Path:
        size = int(h * 0.05)
        header = (
            "[Script Info]\nScriptType: v4.00+\n"
            f"PlayResX: {w}\nPlayResY: {h}\n\n"
            "[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, "
            "Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
            "Alignment, MarginL, MarginR, MarginV, Encoding\n"
            # karaoke highlight = Electric Cyan (#00F5D4 → &H00D4F500 in ASS BGR)
            f"Style: PB,DejaVu Sans,{size},&H00D4F500,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,3,0,2,40,40,{int(h * 0.08)},1\n\n"
            "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n"
        )
        lines = []
        for s in segs:
            words = getattr(s, "words", None) or []
            text = "".join(f"{{\\k{max(1, int((wd.end - wd.start) * 100))}}}{wd.word}" for wd in words) or s.text.strip()
            lines.append(f"Dialogue: 0,{_ts(s.start, True)},{_ts(s.end, True)},PB,,0,0,0,,{text.strip()}")
        path.write_text(header + "\n".join(lines), encoding="utf-8")
        return path

    def _op_remove_region(self, ctx, src: Path, op: dict, out: Path) -> Path:
        info = probe(src)
        x = max(1, int(float(op["x"]) * info.width))
        y = max(1, int(float(op["y"]) * info.height))
        w = min(info.width - x - 1, max(4, int(float(op["w"]) * info.width)))
        h = min(info.height - y - 1, max(4, int(float(op["h"]) * info.height)))
        run_ffmpeg(["-i", src, "-map", "0:v:0", "-map", "0:a?", "-vf", f"delogo=x={x}:y={y}:w={w}:h={h}",
                    *h264_args(17), "-c:a", "copy", out], duration=info.duration, on_progress=ctx.progress.update)
        return out
