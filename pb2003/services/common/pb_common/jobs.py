"""Redis-backed job + asset store shared by the API and the worker.

Layout
  pb:job:{id}            JSON job document (camelCase keys, same shape as the TS `Job` type)
  pb:events:{id}         pub/sub channel carrying ProgressEvent JSON
  pb:asset:{id}          JSON asset document
  pb:creations:{client}  sorted set of job ids (score = created ts) for the "My Creations" gallery
  pb:devices:{client}    set of Expo push tokens
  pb:engines             hash of engine -> "1"/"0" published by the worker on boot
"""

from __future__ import annotations

import json
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Iterable

import redis

JOB_KEY = "pb:job:{}"
EVENTS_CHANNEL = "pb:events:{}"
ASSET_KEY = "pb:asset:{}"
CREATIONS_KEY = "pb:creations:{}"
DEVICES_KEY = "pb:devices:{}"
ENGINES_KEY = "pb:engines"

TERMINAL = frozenset({"succeeded", "failed", "cancelled"})
JOB_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:16]}"


class Store:
    def __init__(self, client: redis.Redis):
        self.r = client

    @classmethod
    def from_url(cls, url: str) -> "Store":
        return cls(redis.Redis.from_url(url, decode_responses=True))

    # ───────────── assets ─────────────
    def save_asset(self, asset: dict[str, Any]) -> None:
        self.r.set(ASSET_KEY.format(asset["id"]), json.dumps(asset), ex=JOB_TTL_SECONDS)

    def get_asset(self, asset_id: str) -> dict[str, Any] | None:
        raw = self.r.get(ASSET_KEY.format(asset_id))
        return json.loads(raw) if raw else None

    def get_assets(self, ids: Iterable[str]) -> dict[str, dict[str, Any] | None]:
        ids = list(ids)
        if not ids:
            return {}
        raws = self.r.mget([ASSET_KEY.format(i) for i in ids])
        return {i: (json.loads(r) if r else None) for i, r in zip(ids, raws)}

    # ───────────── jobs ─────────────
    def create_job(
        self,
        *,
        tool: str,
        inputs: dict[str, str],
        params: dict[str, Any],
        export: dict[str, Any],
        client_id: str,
        original_url: str | None = None,
        batch_id: str | None = None,
    ) -> dict[str, Any]:
        ts = now_iso()
        job = {
            "id": new_id("job"),
            "tool": tool,
            "status": "queued",
            "progress": 0.0,
            "stage": "Waiting for GPU",
            "inputs": inputs,
            "params": params,
            "export": export,
            "clientId": client_id,
            "originalUrl": original_url,
            "batchId": batch_id,
            "createdAt": ts,
            "updatedAt": ts,
        }
        self._write(job)
        self.r.zadd(CREATIONS_KEY.format(client_id), {job["id"]: time.time()})
        return job

    def get_job(self, job_id: str) -> dict[str, Any] | None:
        raw = self.r.get(JOB_KEY.format(job_id))
        return json.loads(raw) if raw else None

    def update_job(self, job_id: str, event: str = "progress", **patch: Any) -> dict[str, Any]:
        """Optimistic merge (WATCH/MULTI) so API cancels and worker progress never clobber each other."""
        key = JOB_KEY.format(job_id)
        with self.r.pipeline() as pipe:
            while True:
                try:
                    pipe.watch(key)
                    raw = pipe.get(key)
                    if raw is None:
                        raise KeyError(job_id)
                    job = json.loads(raw)
                    # never resurrect a cancelled job from a late worker update
                    if job["status"] == "cancelled" and patch.get("status") not in (None, "cancelled"):
                        patch.pop("status", None)
                    job.update({k: v for k, v in patch.items()})
                    job["updatedAt"] = now_iso()
                    pipe.multi()
                    pipe.set(key, json.dumps(job), ex=JOB_TTL_SECONDS)
                    pipe.execute()
                    break
                except redis.WatchError:
                    continue
        self.publish(job, event)
        return job

    def publish(self, job: dict[str, Any], event: str = "progress") -> None:
        self.r.publish(EVENTS_CHANNEL.format(job["id"]), json.dumps({"type": event, "job": public_job(job)}))

    def is_cancelled(self, job_id: str) -> bool:
        job = self.get_job(job_id)
        return bool(job and job["status"] == "cancelled")

    def _write(self, job: dict[str, Any]) -> None:
        self.r.set(JOB_KEY.format(job["id"]), json.dumps(job), ex=JOB_TTL_SECONDS)

    # ───────────── gallery ─────────────
    def list_creations(self, client_id: str, cursor: float | None = None, limit: int = 30):
        key = CREATIONS_KEY.format(client_id)
        max_score = f"({cursor}" if cursor else "+inf"
        rows = self.r.zrevrangebyscore(key, max_score, "-inf", start=0, num=limit + 1, withscores=True)
        jobs = []
        for job_id, _ in rows[:limit]:
            job = self.get_job(job_id)
            if job:
                jobs.append(public_job(job))
            else:
                self.r.zrem(key, job_id)
        next_cursor = str(rows[limit - 1][1]) if len(rows) > limit else None
        return jobs, next_cursor

    def delete_creation(self, client_id: str, job_id: str) -> bool:
        removed = self.r.zrem(CREATIONS_KEY.format(client_id), job_id)
        self.r.delete(JOB_KEY.format(job_id))
        return bool(removed)

    # ───────────── devices / engines ─────────────
    def add_device(self, client_id: str, token: str) -> None:
        self.r.sadd(DEVICES_KEY.format(client_id), token)

    def devices(self, client_id: str) -> list[str]:
        return list(self.r.smembers(DEVICES_KEY.format(client_id)))

    def set_engines(self, engines: dict[str, bool]) -> None:
        if engines:
            self.r.hset(ENGINES_KEY, mapping={k: "1" if v else "0" for k, v in engines.items()})

    def engines(self) -> dict[str, bool]:
        return {k: v == "1" for k, v in self.r.hgetall(ENGINES_KEY).items()}


_PRIVATE_FIELDS = {"clientId", "_paths"}


def public_job(job: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in job.items() if k not in _PRIVATE_FIELDS and v is not None}
