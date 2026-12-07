from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

ToolId = Literal["animate", "talking-head", "overlay", "enhance", "face-swap", "bg-remove", "editor"]


class ExportOptions(BaseModel):
    format: Literal["mp4", "mov", "gif", "png", "webp"] = "mp4"
    resolution: Literal["source", "720p", "1080p", "1440p", "2160p"] = "source"
    bitrate: Literal["auto", "8M", "16M", "35M", "60M"] = "auto"
    fps: float | None = Field(default=None, gt=0, le=240)


class CreateJobRequest(BaseModel):
    tool: ToolId
    inputs: dict[str, str]
    params: dict[str, Any] = Field(default_factory=dict)
    export: ExportOptions = Field(default_factory=ExportOptions)


class CreateBatchRequest(BaseModel):
    tool: ToolId
    items: list[dict[str, str]] = Field(min_length=1, max_length=100)
    params: dict[str, Any] = Field(default_factory=dict)
    export: ExportOptions = Field(default_factory=ExportOptions)


class RegisterDeviceRequest(BaseModel):
    pushToken: str = Field(min_length=10, max_length=200)
    platform: Literal["ios", "android", "web", "desktop"] = "ios"
