"""Render-complete push notifications for the Expo mobile app."""

from __future__ import annotations

import logging
import os

import requests

from pb_common import BRAND_NAME
from pb_common.jobs import Store

log = logging.getLogger("pb2003.notify")
EXPO_PUSH_URL = os.getenv("EXPO_PUSH_URL", "https://exp.host/--/api/v2/push/send")

TITLES = {
    "animate": "Your animation is ready",
    "talking-head": "Your talking avatar is ready",
    "overlay": "Your overlay render is ready",
    "enhance": "Your enhanced media is ready",
    "face-swap": "Your face swap is ready",
    "bg-remove": "Your cut-out is ready",
    "editor": "Your edit is ready",
}


def notify_done(store: Store, job: dict) -> None:
    tokens = store.devices(job.get("clientId", "anon"))
    if not tokens:
        return
    ok = job["status"] == "succeeded"
    messages = [
        {
            "to": t,
            "sound": "default",
            "title": f"{BRAND_NAME} • " + (TITLES.get(job["tool"], "Render complete") if ok else "Render failed"),
            "body": "Tap to preview and export." if ok else (job.get("error") or "Something went wrong.")[:120],
            "data": {"jobId": job["id"], "tool": job["tool"]},
        }
        for t in tokens
        if t.startswith("ExponentPushToken") or t.startswith("ExpoPushToken")
    ]
    if not messages:
        return
    try:
        requests.post(EXPO_PUSH_URL, json=messages, timeout=10)
    except requests.RequestException as e:  # never fail a render because a push failed
        log.warning("push notification failed: %s", e)
