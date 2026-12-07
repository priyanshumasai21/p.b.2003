"""AI Background Remover & Green Screen.

Engines:
  • rembg — danielgatis/rembg sessions (isnet-general-use / u2net / u2net_human_seg / birefnet-general),
            per image or per frame
  • sam2  — facebookresearch/sam2 video predictor: click/box prompt on frame 0, masks propagated through
            the clip (the approach in argildotai/sam2removevideobackground) — temporally stable mattes
Output: transparent alpha (PNG / WebP / ProRes 4444 MOV) or composited over a colour, image, video or blur.
"""

from __future__ import annotations

import time
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from ..context import JobContext, PipelineResult
from ..engines import path, resolve_engine, torch_device
from ..media import assemble_frames, extract_frames
from .base import Pipeline


@lru_cache(maxsize=2)
def _rembg_session(model: str):
    from rembg import new_session

    return new_session(model)


@lru_cache(maxsize=1)
def _sam2_predictor():
    from sam2.build_sam import build_sam2_video_predictor

    return build_sam2_video_predictor("configs/sam2.1/sam2.1_hiera_l.yaml", str(path("sam2")), device=torch_device())


def _hex_to_bgr(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    if len(h) != 6:
        return (212, 245, 0)
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return (b, g, r)


class Compositor:
    """Turns (frame, mask) into the requested output pixels."""

    def __init__(self, ctx: JobContext, size: tuple[int, int]):
        self.mode = ctx.p("background", "transparent")
        self.color = _hex_to_bgr(ctx.p("color", "#00F5D4"))
        self.size = size  # (w, h)
        self.bg_img: np.ndarray | None = None
        self.bg_cap: cv2.VideoCapture | None = None
        bg = ctx.optional("background")
        bg_path = bg.path if bg else (ctx.asset_path(ctx.p("backgroundAssetId")) if ctx.p("backgroundAssetId") else None)
        if self.mode == "image" and bg_path is not None:
            if bg and bg.kind == "video":
                self.bg_cap = cv2.VideoCapture(str(bg_path))
            else:
                self.bg_img = self._cover(cv2.imread(str(bg_path)))
        elif self.mode == "image":
            self.mode = "color"

    @property
    def alpha(self) -> bool:
        return self.mode == "transparent"

    def _cover(self, img: np.ndarray) -> np.ndarray:
        w, h = self.size
        ih, iw = img.shape[:2]
        s = max(w / iw, h / ih)
        img = cv2.resize(img, (int(iw * s + 1), int(ih * s + 1)), interpolation=cv2.INTER_AREA)
        y, x = (img.shape[0] - h) // 2, (img.shape[1] - w) // 2
        return img[y:y + h, x:x + w]

    def _background(self, frame: np.ndarray) -> np.ndarray:
        if self.mode == "blur":
            return cv2.GaussianBlur(frame, (0, 0), sigmaX=max(frame.shape[:2]) / 40)
        if self.bg_cap is not None:
            ok, bgf = self.bg_cap.read()
            if not ok:
                self.bg_cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                ok, bgf = self.bg_cap.read()
            return self._cover(bgf)
        if self.bg_img is not None:
            return self.bg_img
        return np.full_like(frame, self.color)

    def apply(self, frame_bgr: np.ndarray, mask: np.ndarray) -> np.ndarray:
        """mask: float32 0..1, HxW."""
        mask = cv2.GaussianBlur(mask, (3, 3), 0)  # soften stair-stepped edges
        if self.alpha:
            return np.dstack([frame_bgr, (mask * 255).astype(np.uint8)])
        bg = self._background(frame_bgr).astype(np.float32)
        m = mask[..., None]
        return (frame_bgr.astype(np.float32) * m + bg * (1 - m)).astype(np.uint8)


class BackgroundRemovePipeline(Pipeline):
    tool = "bg-remove"

    def stages(self, ctx: JobContext) -> dict[str, float]:
        if ctx.input("media").kind == "image":
            return {"segment": 4}
        return {"extract": 1, "segment": 10, "assemble": 1}

    def run(self, ctx: JobContext) -> PipelineResult:
        src = ctx.input("media")
        engine = resolve_engine(ctx.p("engine", "rembg"), alternatives=("rembg",), fallback=None)
        if src.kind == "image":
            return self._image(ctx, src.path, engine)
        return self._video(ctx, src, engine)

    def _rembg_mask(self, img_bgr: np.ndarray, model: str) -> np.ndarray:
        from rembg import remove

        rgba = remove(Image.fromarray(cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)), session=_rembg_session(model),
                      only_mask=True, post_process_mask=True)
        return np.asarray(rgba, dtype=np.float32) / 255.0

    def _image(self, ctx: JobContext, p: Path, engine: str) -> PipelineResult:
        prog = ctx.progress
        prog.stage("segment", "Isolating subject")
        img = cv2.imread(str(p))
        h, w = img.shape[:2]
        mask = self._rembg_mask(img, ctx.p("model", "isnet-general-use"))
        prog.update(0.7, resolution=f"{w}×{h}", engine="rembg")
        comp = Compositor(ctx, (w, h))
        out = ctx.tmp("cutout.png")
        cv2.imwrite(str(out), comp.apply(img, mask))
        prog.update(1.0)
        return PipelineResult(out, "image", "rembg", alpha=comp.alpha)

    def _video(self, ctx: JobContext, src, engine: str) -> PipelineResult:
        prog = ctx.progress
        info = src.info
        prog.stage("extract", "Extracting frames")
        frames = ctx.tmpdir("frames")
        # SAM 2's video predictor expects a folder of JPEGs named 00000.jpg …
        pattern = "%05d.jpg" if engine == "sam2" else "%08d.png"
        n = extract_frames(src.path, frames, pattern=pattern, info=info, on_progress=prog.update)
        files = sorted(frames.glob("*.jpg" if engine == "sam2" else "*.png"))
        comp = Compositor(ctx, (info.width, info.height))
        out_frames = ctx.tmpdir("matte")

        prog.stage("segment", "SAM 2 tracking subject" if engine == "sam2" else "Removing background")
        t0 = time.monotonic()
        if engine == "sam2":
            for i, (f, mask) in enumerate(self._sam2_masks(ctx, frames, files, info), 1):
                cv2.imwrite(str(out_frames / f"{i:08d}.png"), comp.apply(cv2.imread(str(f)), mask))
                prog.frames(i, n, t0)
        else:
            model = ctx.p("model", "isnet-general-use")
            for i, f in enumerate(files, 1):
                img = cv2.imread(str(f))
                cv2.imwrite(str(out_frames / f"{i:08d}.png"), comp.apply(img, self._rembg_mask(img, model)))
                prog.frames(i, n, t0)

        prog.stage("assemble", "Encoding" + (" with alpha" if comp.alpha else ""))
        out = ctx.tmp("matte.mov" if comp.alpha else "matte.mp4")
        assemble_frames(out_frames, out, fps=info.fps or 30, audio_from=src.path, alpha=comp.alpha,
                        total_frames=n, on_progress=prog.update)
        return PipelineResult(out, "video", engine, alpha=comp.alpha)

    def _sam2_masks(self, ctx: JobContext, frames_dir: Path, files: list[Path], info):
        import torch

        predictor = _sam2_predictor()
        pts = ctx.p("points") or [{"x": 0.5, "y": 0.45, "positive": True}]
        points = np.array([[p["x"] * info.width, p["y"] * info.height] for p in pts], dtype=np.float32)
        labels = np.array([1 if p.get("positive", True) else 0 for p in pts], dtype=np.int32)
        autocast = torch.autocast("cuda", dtype=torch.bfloat16) if torch_device() == "cuda" else _null()
        with torch.inference_mode(), autocast:
            state = predictor.init_state(video_path=str(frames_dir), offload_video_to_cpu=True)
            predictor.add_new_points_or_box(state, frame_idx=0, obj_id=1, points=points, labels=labels)
            for frame_idx, _obj_ids, logits in predictor.propagate_in_video(state):
                mask = (logits[0, 0] > 0.0).float().cpu().numpy().astype(np.float32)
                yield files[frame_idx], mask
            predictor.reset_state(state)


class _null:
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False
