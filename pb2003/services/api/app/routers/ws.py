"""Live render progress over WebSockets.

The worker publishes every progress tick to Redis pub/sub (`pb:events:{job_id}`); this endpoint
relays them to the browser / mobile app. We subscribe *before* sending the snapshot so no event
emitted in between is lost.
"""

from __future__ import annotations

import asyncio
import json

import redis.asyncio as aioredis
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from pb_common.jobs import EVENTS_CHANNEL, JOB_KEY, TERMINAL, public_job
from pb_common.settings import get_settings

router = APIRouter()


@router.websocket("/ws/jobs/{job_id}")
async def job_progress(ws: WebSocket, job_id: str):
    await ws.accept()
    r = aioredis.Redis.from_url(get_settings().redis_url, decode_responses=True)
    pubsub = r.pubsub()
    try:
        await pubsub.subscribe(EVENTS_CHANNEL.format(job_id))

        raw = await r.get(JOB_KEY.format(job_id))
        if raw is None:
            await ws.send_json({"type": "error", "job": {"id": job_id, "status": "failed", "error": "Job not found"}})
            return
        job = json.loads(raw)
        await ws.send_json({"type": "snapshot", "job": public_job(job)})
        if job["status"] in TERMINAL:
            return

        async def client_watch():
            # Detect client disconnects (we never expect inbound messages besides pings)
            while True:
                await ws.receive_text()

        watcher = asyncio.create_task(client_watch())
        try:
            while not watcher.done():
                msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=15.0)
                if msg is None:
                    await ws.send_json({"type": "ping"})
                    continue
                payload = json.loads(msg["data"])
                await ws.send_json(payload)
                if payload["job"].get("status") in TERMINAL:
                    break
        finally:
            watcher.cancel()
    except WebSocketDisconnect:
        pass
    finally:
        await pubsub.unsubscribe()
        await pubsub.aclose()
        await r.aclose()
        try:
            await ws.close()
        except RuntimeError:
            pass
