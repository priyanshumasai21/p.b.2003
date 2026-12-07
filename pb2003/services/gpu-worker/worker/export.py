"""Final export: format/resolution/bitrate presets, AI-disclosure watermark, credit metadata, thumbnails."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Callable

from PIL import Image, ImageDraw, ImageFont, PngImagePlugin

from pb_common import BRAND_NAME, CREDIT_LINE, EXPORT_METADATA

from .media import FONT, even, ffmpeg_escape, h264_args, probe, run_ffmpeg

RES_HEIGHT = {"720p": 720, "1080p": 1080, "1440p": 1440, "2160p": 2160}
WATERMARK_TEXT = f"AI-generated • {BRAND_NAME}"


def _meta_args(extra: dict[str, str] | None = None) -> list[str]:
    meta = {**EXPORT_METADATA, **(extra or {})}
    args: list[str] = []
    for k, v in meta.items():
        args += ["-metadata", f"{k}={v}"]
    return args


def _scale_filter(resolution: str, src_h: int) -> str | None:
    target = RES_HEIGHT.get(resolution)
    if not target or target == src_h:
        return None
    return f"scale=-2:{target}:flags=lanczos"


def _watermark_filter(h: int) -> str:
    size = max(14, int(h * 0.028))
    return (
        f"drawtext=fontfile={FONT}:text='{ffmpeg_escape(WATERMARK_TEXT)}':fontsize={size}:"
        f"fontcolor=white@0.85:box=1:boxcolor=black@0.35:boxborderw={size // 3}:"
        f"x=w-tw-{size}:y=h-th-{size}"
    )


def export_media(
    src: Path,
    kind: str,
    opts: dict[str, Any],
    out_dir: Path,
    *,
    watermark: bool = False,
    alpha: bool = False,
    ai_disclosure: bool = False,
    on_progress: Callable[[float], None] | None = None,
) -> tuple[Path, str]:
    """Returns (output_path, output_kind)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    fmt = opts.get("format", "mp4")
    resolution = opts.get("resolution", "source")
    bitrate = None if opts.get("bitrate", "auto") == "auto" else opts["bitrate"]
    fps = opts.get("fps")
    extra_meta = {"description": "Contains AI-generated or AI-altered content"} if (ai_disclosure or watermark) else {}

    if kind == "image":
        if fmt in ("mp4", "mov", "gif"):
            fmt = "png"  # still image → still format
        return _export_image(src, fmt, resolution, out_dir, watermark, extra_meta), "image"

    info = probe(src)
    vf: list[str] = []
    if fps:
        vf.append(f"fps={fps}")
    if s := _scale_filter(resolution, info.height):
        vf.append(s)
    target_h = RES_HEIGHT.get(resolution, info.height)
    if watermark:
        vf.append(_watermark_filter(target_h))

    base: list[Any] = ["-i", src]
    out = out_dir / f"pb2003.{fmt}"

    if fmt == "mp4":
        vf.append("scale=trunc(iw/2)*2:trunc(ih/2)*2")
        args = [*base, "-map", "0:v:0", "-map", "0:a?", "-map", "0:s?", "-vf", ",".join(vf), *h264_args(18, bitrate),
                "-c:a", "aac", "-b:a", "192k", "-c:s", "mov_text", "-movflags", "+faststart", *_meta_args(extra_meta), out]
    elif fmt == "mov":
        if alpha:
            vf.append("format=yuva444p10le")
            codec = ["-c:v", "prores_ks", "-profile:v", "4444", "-vendor", "apl0"]
        else:
            codec = ["-c:v", "prores_ks", "-profile:v", "3", "-pix_fmt", "yuv422p10le"]
        args = [*base, "-map", "0:v:0", "-map", "0:a?", *(["-vf", ",".join(vf)] if vf else []), *codec,
                "-c:a", "pcm_s16le", *_meta_args(extra_meta), out]
    elif fmt == "gif":
        gif_fps = min(fps or 15, 24)
        width = min(info.width, 720)
        chain = ",".join([*vf, f"fps={gif_fps}", f"scale={even(width)}:-1:flags=lanczos"])
        args = [*base, "-filter_complex",
                f"[0:v]{chain},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a",
                "-loop", "0", out]
    elif fmt == "webp":
        vf.append("format=yuva420p" if alpha else "format=yuv420p")
        args = [*base, "-vf", ",".join(vf), "-c:v", "libwebp_anim" if _has_encoder("libwebp_anim") else "libwebp",
                "-lossless", "0", "-q:v", "82", "-loop", "0", "-an", out]
    elif fmt == "png":
        # video → poster frame (middle of clip)
        args = ["-ss", f"{info.duration / 2:.3f}", *base, "-frames:v", "1", *(["-vf", ",".join(vf)] if vf else []), out]
        run_ffmpeg(args)
        return out, "image"
    else:
        raise ValueError(f"Unsupported export format: {fmt}")

    run_ffmpeg(args, duration=info.duration, on_progress=on_progress)
    return out, "video"


def _has_encoder(name: str) -> bool:
    import subprocess

    r = subprocess.run(["ffmpeg", "-hide_banner", "-encoders"], capture_output=True, text=True)
    return f" {name} " in r.stdout


def _export_image(src: Path, fmt: str, resolution: str, out_dir: Path, watermark: bool, extra_meta: dict) -> Path:
    im = Image.open(src)
    im.load()
    target = RES_HEIGHT.get(resolution)
    if target and im.height != target:
        im = im.resize((even(im.width * target / im.height), target), Image.LANCZOS)
    if watermark:
        im = watermark_image(im)
    meta = {**EXPORT_METADATA, **extra_meta}
    out = out_dir / f"pb2003.{fmt}"
    if fmt == "png":
        info = PngImagePlugin.PngInfo()
        for k, v in meta.items():
            info.add_text(k.title(), v)
        info.add_text("Software", f"{BRAND_NAME} • {CREDIT_LINE}")
        im.save(out, pnginfo=info, optimize=True)
    elif fmt == "webp":
        exif = Image.Exif()
        exif[0x013B] = meta["artist"]           # Artist
        exif[0x0131] = f"{BRAND_NAME}"          # Software
        exif[0x010E] = meta["comment"]          # ImageDescription
        im.save(out, quality=92, method=6, exif=exif)
    else:
        raise ValueError(f"Unsupported image format: {fmt}")
    return out


def watermark_image(im: Image.Image) -> Image.Image:
    base = im.convert("RGBA")
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    size = max(14, int(base.height * 0.028))
    try:
        font = ImageFont.truetype(FONT, size)
    except OSError:
        font = ImageFont.load_default()
    l, t, r, b = draw.textbbox((0, 0), WATERMARK_TEXT, font=font)
    pad = size // 2
    x, y = base.width - (r - l) - size - pad, base.height - (b - t) - size - pad
    draw.rounded_rectangle((x - pad, y - pad, x + (r - l) + pad, y + (b - t) + pad), radius=pad, fill=(0, 0, 0, 90))
    draw.text((x - l, y - t), WATERMARK_TEXT, font=font, fill=(255, 255, 255, 220))
    merged = Image.alpha_composite(base, layer)
    return merged if im.mode == "RGBA" else merged.convert("RGB")


def make_thumbnail(src: Path, kind: str, out_dir: Path) -> Path:
    out = out_dir / "preview.webp"
    if kind == "image":
        im = Image.open(src)
        im.thumbnail((640, 640))
        im.save(out, quality=80)
    else:
        info = probe(src)
        run_ffmpeg(["-ss", f"{info.duration * 0.33:.3f}", "-i", src, "-frames:v", "1",
                    "-vf", "scale=640:-2:force_original_aspect_ratio=decrease", "-q:v", "80", out])
    return out
