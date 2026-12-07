"""Video Image-Overlay Studio — composite logos / stickers / images onto a video on a timeline.

Each layer: relative position (x, y), relative width, start/end seconds, opacity and fade in/out.
Built as a single FFmpeg filter_complex graph so the base video is decoded and encoded exactly once.
"""

from __future__ import annotations

from ..context import JobContext, PipelineResult
from ..media import even, h264_args, run_ffmpeg
from .base import Pipeline


class OverlayPipeline(Pipeline):
    tool = "overlay"

    def stages(self, ctx: JobContext) -> dict[str, float]:
        return {"composite": 10}

    def run(self, ctx: JobContext) -> PipelineResult:
        prog = ctx.progress
        base = ctx.input("video")
        info = base.info
        W, H, D = info.width, info.height, info.duration
        layers = list(ctx.p("layers", []))
        if not layers:  # no timeline edits → each uploaded layer full-length, stacked in the top-right corner
            layers = [
                {"assetId": f.asset_id, "x": 0.78, "y": 0.04 + 0.16 * i, "width": 0.18, "start": 0, "end": D,
                 "opacity": 0.9, "fadeSeconds": 0.4}
                for i, f in enumerate(ctx.inputs_for("layer"))
            ]

        prog.stage("composite", f"Compositing {len(layers)} layer(s)")
        args: list = ["-i", base.path]
        graph: list[str] = []
        last = "0:v"
        for i, layer in enumerate(layers, start=1):
            start = max(0.0, float(layer.get("start", 0)))
            end = min(D, float(layer.get("end", D)))
            if end <= start:
                continue
            fade = max(0.0, min(float(layer.get("fadeSeconds", 0.3)), (end - start) / 2))
            opacity = max(0.0, min(float(layer.get("opacity", 1.0)), 1.0))
            w_px = even(W * max(0.02, min(float(layer.get("width", 0.2)), 1.0)))
            x_px = int(W * float(layer.get("x", 0)))
            y_px = int(H * float(layer.get("y", 0)))
            args += ["-loop", "1", "-t", f"{D:.3f}", "-i", ctx.asset_path(layer["assetId"])]

            chain = [f"scale={w_px}:-2", "format=rgba", f"colorchannelmixer=aa={opacity:.3f}"]
            if fade > 0:
                chain += [f"fade=t=in:st={start:.3f}:d={fade:.3f}:alpha=1",
                          f"fade=t=out:st={end - fade:.3f}:d={fade:.3f}:alpha=1"]
            graph.append(f"[{i}:v]{','.join(chain)}[ov{i}]")
            graph.append(f"[{last}][ov{i}]overlay=x={x_px}:y={y_px}:enable='between(t,{start:.3f},{end:.3f})':"
                         f"eof_action=pass:format=auto[v{i}]")
            last = f"v{i}"

        out = ctx.tmp("overlay.mp4")
        if not graph:
            raise ValueError("No visible overlay layers — check start/end times.")
        graph.append(f"[{last}]format=yuv420p[vout]")
        args += ["-filter_complex", ";".join(graph), "-map", "[vout]", "-map", "0:a?",
                 *h264_args(17), "-c:a", "copy", "-t", f"{D:.3f}", out]
        run_ffmpeg(args, duration=D, on_progress=prog.update)
        prog.update(1.0, resolution=info.resolution, engine="ffmpeg")
        return PipelineResult(out, "video", "ffmpeg")
