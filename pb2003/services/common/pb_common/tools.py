"""Tool catalogue mirrored from packages/shared/src/tools.ts (input roles + accepted kinds)."""

from __future__ import annotations

TOOL_INPUTS: dict[str, dict[str, dict]] = {
    "animate": {
        "image": {"accepts": {"image"}, "optional": False},
        "driving": {"accepts": {"video"}, "optional": True},
    },
    "talking-head": {
        "face": {"accepts": {"image", "video"}, "optional": False},
        "audio": {"accepts": {"audio", "video"}, "optional": False},
    },
    "overlay": {
        "video": {"accepts": {"video"}, "optional": False},
        "layer": {"accepts": {"image"}, "optional": False, "multiple": True},
    },
    "enhance": {
        "media": {"accepts": {"image", "video"}, "optional": False},
    },
    "face-swap": {
        "source": {"accepts": {"image"}, "optional": False, "multiple": True},
        "target": {"accepts": {"image", "video"}, "optional": False},
    },
    "bg-remove": {
        "media": {"accepts": {"image", "video"}, "optional": False},
        "background": {"accepts": {"image", "video"}, "optional": True},
    },
    "editor": {
        "video": {"accepts": {"video"}, "optional": False},
    },
}

TOOL_IDS = tuple(TOOL_INPUTS)

# Which input role is "the original" for the before/after comparator.
PRIMARY_ROLE = {
    "animate": "image",
    "talking-head": "face",
    "overlay": "video",
    "enhance": "media",
    "face-swap": "target",
    "bg-remove": "media",
    "editor": "video",
}


def base_role(role: str) -> str:
    """'layer.2' -> 'layer'"""
    return role.split(".", 1)[0]
