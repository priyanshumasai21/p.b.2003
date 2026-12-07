"""Lightweight media inspection for uploads (ffprobe + Pillow)."""

from __future__ import annotations

import json
import mimetypes
import subprocess
from pathlib import Path

from PIL import Image

IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff", ".heic", ".heif"}
VIDEO_EXT = {".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi", ".gif"}
AUDIO_EXT = {".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus"}


def kind_for(filename: str, mime: str | None) -> str | None:
    ext = Path(filename).suffix.lower()
    if ext in IMAGE_EXT or ((mime or "").startswith("image/") and ext != ".gif"):
        return "image"
    if ext in VIDEO_EXT or (mime or "").startswith("video/"):
        return "video"
    if ext in AUDIO_EXT or (mime or "").startswith("audio/"):
        return "audio"
    return None


def guess_mime(filename: str) -> str:
    return mimetypes.guess_type(filename)[0] or "application/octet-stream"


def probe(path: Path, kind: str) -> dict:
    if kind == "image":
        try:
            with Image.open(path) as im:
                return {"width": im.width, "height": im.height}
        except Exception:
            pass  # fall through to ffprobe (e.g. HEIC without plugin)
    try:
        out = subprocess.run(
            [
                "ffprobe", "-v", "error", "-print_format", "json",
                "-show_streams", "-show_format", str(path),
            ],
            capture_output=True, text=True, timeout=30, check=True,
        ).stdout
        data = json.loads(out)
    except Exception:
        return {}
    info: dict = {}
    fmt = data.get("format", {})
    if fmt.get("duration"):
        info["duration"] = round(float(fmt["duration"]), 3)
    for s in data.get("streams", []):
        if s.get("codec_type") == "video" and "width" not in info:
            info["width"], info["height"] = s.get("width"), s.get("height")
            rate = s.get("avg_frame_rate") or s.get("r_frame_rate") or "0/1"
            num, _, den = rate.partition("/")
            try:
                fps = float(num) / float(den or 1)
                if fps > 0:
                    info["fps"] = round(fps, 3)
            except (ValueError, ZeroDivisionError):
                pass
    return info
