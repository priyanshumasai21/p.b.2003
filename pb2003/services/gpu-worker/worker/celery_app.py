from __future__ import annotations

import logging

from celery import Celery
from celery.signals import worker_ready

from pb_common.jobs import Store
from pb_common.settings import get_settings

settings = get_settings()

app = Celery("pb2003-worker", broker=settings.redis_url, backend=settings.redis_url, include=["worker.tasks"])
app.conf.update(
    task_default_queue="gpu",
    task_acks_late=True,                # re-queue if the worker dies mid-render
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,       # one render at a time per GPU slot
    task_track_started=True,
    result_expires=3600,
    broker_transport_options={"visibility_timeout": 6 * 3600},  # long Wan / 4K renders
    worker_max_tasks_per_child=50,      # recycle to free fragmented VRAM
)

log = logging.getLogger("pb2003")


@worker_ready.connect
def _announce_engines(**_):
    from .engines import detect_engines

    engines = detect_engines()
    Store.from_url(settings.redis_url).set_engines(engines)
    ready = ", ".join(k for k, v in sorted(engines.items()) if v) or "ffmpeg fallbacks only"
    log.info("P.B.2003 worker ready • engines: %s", ready)
