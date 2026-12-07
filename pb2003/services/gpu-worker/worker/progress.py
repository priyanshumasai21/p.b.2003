"""Stage-weighted progress reporting → Redis pub/sub → API WebSocket → progress ring in the UI."""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any

from pb_common.jobs import Store


class JobCancelled(Exception):
    pass


@dataclass
class ProgressReporter:
    store: Store
    job_id: str
    stages: dict[str, float] = field(default_factory=dict)  # name -> weight
    min_interval: float = 0.25

    _done_weight: float = 0.0
    _current: str | None = None
    _last_emit: float = 0.0
    _last_cancel_check: float = 0.0
    _stage_started: float = 0.0
    _job_started: float = field(default_factory=time.monotonic)
    telemetry: dict[str, Any] = field(default_factory=dict)

    def plan(self, **stages: float) -> None:
        """Declare stages with relative weights, e.g. plan(extract=1, upscale=8, encode=1)."""
        total = sum(stages.values()) or 1.0
        self.stages = {k: v / total for k, v in stages.items()}
        self._done_weight = 0.0

    def stage(self, name: str, label: str | None = None) -> None:
        if self._current and self._current in self.stages:
            self._done_weight += self.stages[self._current]
        self._current = name
        self._stage_started = time.monotonic()
        self._emit(0.0, label or name.replace("_", " ").title(), force=True)

    def update(self, fraction: float, **telemetry: Any) -> None:
        """Report progress within the current stage (0..1) plus optional telemetry."""
        fraction = max(0.0, min(1.0, fraction))
        if telemetry:
            self.telemetry.update({k: v for k, v in telemetry.items() if v is not None})
        overall = self._overall(fraction)
        if overall > 0.03:
            elapsed = time.monotonic() - self._job_started
            self.telemetry["etaSeconds"] = round(elapsed * (1 - overall) / overall, 1)
        self._emit(fraction)

    def _overall(self, fraction: float) -> float:
        weight = self.stages.get(self._current or "", 0.0) if self.stages else 1.0
        return min(0.99, self._done_weight + weight * fraction)

    def frames(self, i: int, n: int, t0: float) -> None:
        """Convenience for per-frame loops: computes fps + frame telemetry."""
        dt = max(time.monotonic() - t0, 1e-6)
        self.update(i / max(n, 1), frame=i, totalFrames=n, fps=round(i / dt, 2))

    def check_cancelled(self) -> None:
        now = time.monotonic()
        if now - self._last_cancel_check < 1.0:
            return
        self._last_cancel_check = now
        if self.store.is_cancelled(self.job_id):
            raise JobCancelled()

    def _emit(self, fraction: float, label: str | None = None, force: bool = False) -> None:
        now = time.monotonic()
        if not force and now - self._last_emit < self.min_interval:
            return
        self._last_emit = now
        overall = self._overall(fraction)
        patch: dict[str, Any] = {"progress": round(overall, 4), "telemetry": dict(self.telemetry)}
        if label:
            patch["stage"] = label
        self._gpu_mem()
        self.store.update_job(self.job_id, **patch)
        self.check_cancelled()

    def _gpu_mem(self) -> None:
        try:
            import torch

            if torch.cuda.is_available():
                self.telemetry["gpuMemMb"] = int(torch.cuda.max_memory_allocated() / 2**20)
        except Exception:
            pass
