from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from pb_common.jobs import Store
from pb_common.settings import Settings
from pb_common.tools import base_role

from .media import MediaInfo, probe
from .progress import ProgressReporter


@dataclass
class InputFile:
    role: str
    asset_id: str
    path: Path
    kind: str
    filename: str
    _info: MediaInfo | None = None

    @property
    def info(self) -> MediaInfo:
        if self._info is None:
            self._info = probe(self.path)
        return self._info


@dataclass
class PipelineResult:
    path: Path
    kind: str  # image | video
    engine: str
    alpha: bool = False
    extra: dict[str, Any] = field(default_factory=dict)


@dataclass
class JobContext:
    job: dict[str, Any]
    store: Store
    settings: Settings
    progress: ProgressReporter
    workdir: Path
    outdir: Path
    inputs: dict[str, InputFile]

    @property
    def id(self) -> str:
        return self.job["id"]

    @property
    def params(self) -> dict[str, Any]:
        return self.job.get("params", {})

    def p(self, key: str, default: Any = None) -> Any:
        v = self.params.get(key)
        return default if v is None else v

    def input(self, role: str) -> InputFile:
        if role not in self.inputs:
            raise ValueError(f"Missing input '{role}'")
        return self.inputs[role]

    def optional(self, role: str) -> InputFile | None:
        return self.inputs.get(role)

    def inputs_for(self, role: str) -> list[InputFile]:
        """All inputs for a multi-asset role, in order (role, role.0, role.1, …)."""
        items = [(k, v) for k, v in self.inputs.items() if base_role(k) == role]
        items.sort(key=lambda kv: int(kv[0].split(".")[1]) if "." in kv[0] else -1)
        return [v for _, v in items]

    def asset_path(self, asset_id: str) -> Path:
        for f in self.inputs.values():
            if f.asset_id == asset_id:
                return f.path
        asset = self.store.get_asset(asset_id)
        if not asset:
            raise ValueError(f"Asset {asset_id} not found")
        return Path(asset["path"])

    def tmp(self, name: str) -> Path:
        p = self.workdir / name
        p.parent.mkdir(parents=True, exist_ok=True)
        return p

    def tmpdir(self, name: str) -> Path:
        p = self.workdir / name
        p.mkdir(parents=True, exist_ok=True)
        return p
