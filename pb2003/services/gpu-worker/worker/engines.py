"""Discover which inference backends are actually usable inside this worker.

Every pipeline asks `resolve_engine()` for its preferred engine; if the weights / repo / GPU aren't
present it transparently degrades to an FFmpeg or CPU implementation (and says so in telemetry),
so the whole stack works end-to-end on a laptop and simply gets better on a GPU box.
"""

from __future__ import annotations

import importlib.util
import os
import shutil
import sys
from functools import lru_cache
from pathlib import Path

from pb_common.settings import get_settings


class EngineUnavailable(RuntimeError):
    pass


def _has_module(name: str) -> bool:
    return importlib.util.find_spec(name) is not None


def repo(name: str, env: str, default: str) -> Path:
    return Path(os.getenv(env, f"/opt/repos/{default}"))


def repo_python(venv: str) -> str:
    """Interpreter for an upstream repo's isolated venv (falls back to the worker interpreter)."""
    p = Path(os.getenv("VENVS_DIR", "/opt/venvs")) / venv / "bin" / "python"
    return str(p) if p.exists() else sys.executable


@lru_cache
def cuda_available() -> bool:
    if get_settings().device != "cuda":
        return False
    try:
        import torch

        return bool(torch.cuda.is_available())
    except Exception:
        return False


def torch_device() -> str:
    return "cuda" if cuda_available() else "cpu"


def ort_providers() -> list[str]:
    try:
        import onnxruntime as ort

        avail = ort.get_available_providers()
    except Exception:
        return ["CPUExecutionProvider"]
    order = ["CUDAExecutionProvider", "CPUExecutionProvider"] if cuda_available() else ["CPUExecutionProvider"]
    return [p for p in order if p in avail] or ["CPUExecutionProvider"]


def models_dir() -> Path:
    return get_settings().models_dir


PATHS = {
    "wan_repo": lambda: repo("wan", "WAN_REPO", "Wan2.1"),
    "wan_ckpt": lambda: Path(os.getenv("WAN_CKPT_DIR", str(models_dir() / "Wan2.1-I2V-14B-480P"))),
    "liveportrait_repo": lambda: repo("liveportrait", "LIVEPORTRAIT_REPO", "LivePortrait"),
    "sadtalker_repo": lambda: repo("sadtalker", "SADTALKER_REPO", "SadTalker"),
    "wav2lip_repo": lambda: repo("wav2lip", "WAV2LIP_REPO", "Wav2Lip"),
    "rife_repo": lambda: repo("rife", "RIFE_REPO", "Practical-RIFE"),
    "codeformer_repo": lambda: repo("codeformer", "CODEFORMER_REPO", "CodeFormer"),
    "inswapper": lambda: models_dir() / "insightface" / "models" / "inswapper_128.onnx",
    "gfpgan": lambda: models_dir() / "gfpgan" / "GFPGANv1.4.pth",
    "realesrgan_x4": lambda: models_dir() / "realesrgan" / "RealESRGAN_x4plus.pth",
    "realesrgan_x2": lambda: models_dir() / "realesrgan" / "RealESRGAN_x2plus.pth",
    "sam2": lambda: models_dir() / "sam2" / "sam2.1_hiera_large.pt",
}


def path(key: str) -> Path:
    return PATHS[key]()


def detect_engines() -> dict[str, bool]:
    gpu = cuda_available()
    return {
        "cuda": gpu,
        "ffmpeg": shutil.which("ffmpeg") is not None,
        "wan2.1": gpu and (path("wan_repo") / "generate.py").exists() and path("wan_ckpt").exists(),
        "liveportrait": (path("liveportrait_repo") / "inference.py").exists()
        and (path("liveportrait_repo") / "pretrained_weights" / "liveportrait").exists(),
        "sadtalker": (path("sadtalker_repo") / "inference.py").exists()
        and (path("sadtalker_repo") / "checkpoints").exists(),
        "wav2lip": (path("wav2lip_repo") / "checkpoints" / "wav2lip_gan.pth").exists(),
        "realesrgan": _has_module("realesrgan") and path("realesrgan_x4").exists(),
        "video2x": shutil.which(os.getenv("VIDEO2X_BIN", "video2x")) is not None,
        "rife": (path("rife_repo") / "train_log" / "flownet.pkl").exists(),
        "inswapper": _has_module("insightface") and path("inswapper").exists(),
        "codeformer": (path("codeformer_repo") / "weights" / "CodeFormer" / "codeformer.pth").exists(),
        "gfpgan": _has_module("gfpgan") and path("gfpgan").exists(),
        "rembg": _has_module("rembg"),
        "sam2": _has_module("sam2") and path("sam2").exists(),
        "whisper": _has_module("faster_whisper"),
    }


@lru_cache
def _engines_cached() -> dict[str, bool]:
    return detect_engines()


def available(engine: str) -> bool:
    return _engines_cached().get(engine, False)


def resolve_engine(requested: str, *, fallback: str | None = "fallback", alternatives: tuple[str, ...] = ()) -> str:
    """Return the requested engine if usable, else the first usable alternative, else the fallback."""
    if requested == "fallback":
        return requested
    for candidate in (requested, *alternatives):
        if available(candidate):
            return candidate
    if fallback is None:
        raise EngineUnavailable(
            f"The '{requested}' engine is not installed on this worker. "
            "Run scripts/download_models.sh or see README › Models."
        )
    return fallback
