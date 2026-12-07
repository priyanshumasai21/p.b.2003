from __future__ import annotations

import re
from functools import lru_cache

from celery import Celery
from fastapi import Header

from pb_common.jobs import Store
from pb_common.settings import get_settings

_CLIENT_RE = re.compile(r"^[A-Za-z0-9_-]{4,64}$")


@lru_cache
def get_store() -> Store:
    return Store.from_url(get_settings().redis_url)


@lru_cache
def get_celery() -> Celery:
    s = get_settings()
    app = Celery("pb2003-api", broker=s.redis_url, backend=s.redis_url)
    app.conf.task_default_queue = "gpu"
    return app


def client_id(x_pb_client: str | None = Header(default=None)) -> str:
    """Lightweight per-device scoping for the gallery. Swap for real auth (JWT/OAuth) in production."""
    if x_pb_client and _CLIENT_RE.match(x_pb_client):
        return x_pb_client
    return "anon"
