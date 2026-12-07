"""FFmpeg / ffprobe helpers: probing, progress-aware encoding, frame extraction & reassembly with audio."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import threading
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Callable, Sequence

from pb_common.settings import get_settings

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


class FFmpegError(RuntimeError):
    pass


@dataclass
class MediaInfo:
    kind: str  # image | video | audio
    width: int = 0
    height: int = 0
    duration: float = 0.0
    fps: float = 0.0
    frames: int = 0
    has_audio: bool = False
    has_alpha: bool = False

    @property
    def resolution(self) -> str:
        return f"{self.width}×{self.height}"


IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}


def probe(path: Path | str) -> MediaInfo:
    path = Path(path)
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", str(path)],
        capture_output=True, text=True, timeout=60,
    )
    if out.returncode != 0:
        raise FFmpegError(f"ffprobe failed for {path.name}: {out.stderr.strip()[:300]}")
    data = json.loads(out.stdout)
    v = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), None)
    a = next((s for s in data.get("streams", []) if s.get("codec_type") == "audio"), None)
    duration = float(data.get("format", {}).get("duration") or 0)
    if v is None:
        return MediaInfo(kind="audio", duration=duration, has_audio=a is not None)
    num, _, den = (v.get("avg_frame_rate") or v.get("r_frame_rate") or "0/1").partition("/")
    try:
        fps = float(num) / float(den or 1)
    except ZeroDivisionError:
        fps = 0.0
    is_image = path.suffix.lower() in IMAGE_EXT or (duration == 0 and int(v.get("nb_frames") or 1) <= 1)
    frames = int(v.get("nb_frames") or 0) or int(round(duration * fps))
    pix = v.get("pix_fmt", "")
    return MediaInfo(
        kind="image" if is_image else "video",
        width=int(v.get("width") or 0),
        height=int(v.get("height") or 0),
        duration=duration,
        fps=round(fps, 3),
        frames=frames,
        has_audio=a is not None,
        has_alpha=any(t in pix for t in ("yuva", "rgba", "argb", "bgra", "ya8", "gbrap")),
    )


_TIME_RE = re.compile(r"out_time_(?:us|ms)=(\d+)")


def run_ffmpeg(
    args: Sequence[str],
    *,
    duration: float | None = None,
    on_progress: Callable[[float], None] | None = None,
) -> None:
    """Run ffmpeg, streaming `-progress` output into on_progress(fraction)."""
    cmd = ["ffmpeg", "-hide_banner", "-nostdin", "-y", "-loglevel", "error", "-progress", "pipe:1", *map(str, args)]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, bufsize=1)
    err_lines: list[str] = []
    t = threading.Thread(target=lambda: err_lines.extend(proc.stderr or []), daemon=True)
    t.start()
    try:
        for line in proc.stdout or []:
            m = _TIME_RE.search(line)
            if m and duration and on_progress:
                on_progress(min(1.0, int(m.group(1)) / 1e6 / duration))
        proc.wait()
    except BaseException:
        proc.kill()
        raise
    t.join(timeout=2)
    if proc.returncode != 0:
        raise FFmpegError("ffmpeg failed: " + "".join(err_lines[-15:]).strip()[:1500])


def run_logged(
    cmd: Sequence[str],
    *,
    cwd: Path | None = None,
    on_line: Callable[[str], None] | None = None,
    env: dict[str, str] | None = None,
) -> str:
    """Run an upstream repo's CLI, forwarding each stdout/stderr line (tqdm included) to on_line."""
    import os

    proc = subprocess.Popen(
        list(map(str, cmd)), cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        text=True, bufsize=1, env={**os.environ, **(env or {})},
    )
    tail: list[str] = []
    try:
        assert proc.stdout
        buf = ""
        while chunk := proc.stdout.read(256):
            buf += chunk
            # tqdm uses \r; split on both so progress bars stream
            *lines, buf = re.split(r"[\r\n]", buf)
            for line in lines:
                if line.strip():
                    tail = (tail + [line])[-40:]
                    if on_line:
                        on_line(line)
        proc.wait()
    except BaseException:
        proc.kill()
        raise
    if proc.returncode != 0:
        raise RuntimeError(f"{Path(str(cmd[1])).name} failed:\n" + "\n".join(tail[-12:]))
    return "\n".join(tail)


_TQDM_RE = re.compile(r"(\d+)/(\d+)\s*\[")


def tqdm_fraction(line: str) -> float | None:
    m = _TQDM_RE.search(line)
    if not m:
        return None
    a, b = int(m.group(1)), int(m.group(2))
    return a / b if b else None


@lru_cache
def nvenc_available() -> bool:
    s = get_settings()
    if s.ffmpeg_hwaccel == "none" or s.device != "cuda":
        return False
    try:
        r = subprocess.run(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=black:s=256x256:d=0.1",
             "-c:v", "h264_nvenc", "-f", "null", "-"],
            capture_output=True, timeout=20,
        )
        return r.returncode == 0
    except Exception:
        return False


def h264_args(crf: int = 18, bitrate: str | None = None) -> list[str]:
    if nvenc_available():
        args = ["-c:v", "h264_nvenc", "-preset", "p5", "-tune", "hq"]
        args += ["-b:v", bitrate, "-maxrate", bitrate] if bitrate else ["-rc", "vbr", "-cq", str(crf + 1), "-b:v", "0"]
    else:
        args = ["-c:v", "libx264", "-preset", "medium"]
        args += ["-b:v", bitrate, "-maxrate", bitrate, "-bufsize", bitrate] if bitrate else ["-crf", str(crf)]
    return args + ["-pix_fmt", "yuv420p"]


def even(n: float) -> int:
    return max(2, int(n) // 2 * 2)


def extract_frames(src: Path, out_dir: Path, *, pattern: str = "%08d.png", fps: float | None = None,
                   vf: str | None = None, info: MediaInfo | None = None,
                   on_progress: Callable[[float], None] | None = None) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    info = info or probe(src)
    filters = [f for f in (vf, f"fps={fps}" if fps else None) if f]
    args = ["-i", src, *(["-vf", ",".join(filters)] if filters else []), "-vsync", "0", out_dir / pattern]
    run_ffmpeg(args, duration=info.duration, on_progress=on_progress)
    return len(list(out_dir.glob("*" + Path(pattern).suffix)))


def assemble_frames(frames_dir: Path, out: Path, *, fps: float, audio_from: Path | None = None,
                    pattern: str = "%08d.png", vf: str | None = None, alpha: bool = False,
                    total_frames: int | None = None, on_progress: Callable[[float], None] | None = None) -> Path:
    """Frames → video, re-attaching the original audio track untouched (the upscale-enhance trick)."""
    args: list = ["-framerate", fps, "-i", frames_dir / pattern]
    if audio_from:
        args += ["-i", audio_from, "-map", "0:v:0", "-map", "1:a:0?", "-c:a", "copy", "-shortest"]
    filters = [vf] if vf else []
    if alpha:
        args += ["-vf", ",".join(filters + ["format=yuva444p10le"])] if filters else ["-pix_fmt", "yuva444p10le"]
        args += ["-c:v", "prores_ks", "-profile:v", "4444", "-vendor", "apl0"]
    else:
        filters.append("scale=trunc(iw/2)*2:trunc(ih/2)*2")
        args += ["-vf", ",".join(filters), *h264_args(16)]
    args += [out]
    duration = (total_frames / fps) if total_frames and fps else None
    run_ffmpeg(args, duration=duration, on_progress=on_progress)
    return out


def mux_audio(video: Path, audio_src: Path, out: Path) -> Path:
    """Copy video stream from `video` and audio from `audio_src` (if it has any)."""
    if not probe(audio_src).has_audio:
        shutil.copy(video, out)
        return out
    run_ffmpeg(["-i", video, "-i", audio_src, "-map", "0:v:0", "-map", "1:a:0", "-c", "copy", "-shortest", out])
    return out


def to_wav(src: Path, out: Path, sr: int = 16000) -> Path:
    run_ffmpeg(["-i", src, "-vn", "-ac", "1", "-ar", sr, "-c:a", "pcm_s16le", out])
    return out


def first_frame(src: Path, out: Path) -> Path:
    run_ffmpeg(["-i", src, "-frames:v", "1", out])
    return out


def ffmpeg_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace(":", r"\:").replace("'", r"\'").replace("%", r"\%")
