from __future__ import annotations

from abc import ABC, abstractmethod

from ..context import JobContext, PipelineResult


class Pipeline(ABC):
    """A studio tool. Subclasses declare weighted stages for the progress ring and implement run()."""

    tool: str
    export_weight: float = 1.0

    def stages(self, ctx: JobContext) -> dict[str, float]:
        return {"process": 10.0}

    @abstractmethod
    def run(self, ctx: JobContext) -> PipelineResult: ...
