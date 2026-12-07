from .animate import AnimatePipeline
from .base import Pipeline
from .bg_remove import BackgroundRemovePipeline
from .editor import EditorPipeline
from .enhance import EnhancePipeline
from .face_swap import FaceSwapPipeline
from .overlay import OverlayPipeline
from .talking_head import TalkingHeadPipeline

PIPELINES: dict[str, type[Pipeline]] = {
    "animate": AnimatePipeline,
    "talking-head": TalkingHeadPipeline,
    "overlay": OverlayPipeline,
    "enhance": EnhancePipeline,
    "face-swap": FaceSwapPipeline,
    "bg-remove": BackgroundRemovePipeline,
    "editor": EditorPipeline,
}

__all__ = ["PIPELINES", "Pipeline"]
