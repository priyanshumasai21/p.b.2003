from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path


def _bool(name: str, default: bool) -> bool:
    v = os.getenv(name)
    return default if v is None else v.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    redis_url: str = field(default_factory=lambda: os.getenv("REDIS_URL", "redis://localhost:6379/0"))
    data_dir: Path = field(default_factory=lambda: Path(os.getenv("DATA_DIR", "./data")).resolve())
    models_dir: Path = field(default_factory=lambda: Path(os.getenv("MODELS_DIR", "./models")).resolve())
    public_api_url: str = field(default_factory=lambda: os.getenv("PUBLIC_API_URL", "http://localhost:8000"))
    max_upload_mb: int = field(default_factory=lambda: int(os.getenv("MAX_UPLOAD_MB", "1024")))
    allowed_origins: tuple[str, ...] = field(
        default_factory=lambda: tuple(
            o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",") if o.strip()
        )
    )
    face_swap_require_consent: bool = field(default_factory=lambda: _bool("FACE_SWAP_REQUIRE_CONSENT", True))
    face_swap_force_watermark: bool = field(default_factory=lambda: _bool("FACE_SWAP_FORCE_WATERMARK", False))
    device: str = field(default_factory=lambda: os.getenv("PB_DEVICE", "cuda"))
    ffmpeg_hwaccel: str = field(default_factory=lambda: os.getenv("FFMPEG_HWACCEL", "auto"))

    @property
    def uploads_dir(self) -> Path:
        return self.data_dir / "uploads"

    @property
    def outputs_dir(self) -> Path:
        return self.data_dir / "outputs"

    @property
    def work_dir(self) -> Path:
        return self.data_dir / "work"

    def ensure_dirs(self) -> None:
        for d in (self.uploads_dir, self.outputs_dir, self.work_dir, self.models_dir):
            d.mkdir(parents=True, exist_ok=True)

    def media_url(self, path: Path) -> str:
        """Server-relative URL for a file inside DATA_DIR (served at /media)."""
        rel = Path(path).resolve().relative_to(self.data_dir)
        return f"/media/{rel.as_posix()}"


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    s.ensure_dirs()
    return s
