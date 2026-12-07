from __future__ import annotations

import shutil

from fastapi import APIRouter, Depends, HTTPException, Response

from pb_common.jobs import Store
from pb_common.settings import get_settings

from ..deps import client_id, get_store
from ..schemas import RegisterDeviceRequest

router = APIRouter(prefix="/api/v1", tags=["gallery"])


@router.get("/creations")
def list_creations(
    cursor: float | None = None,
    limit: int = 30,
    store: Store = Depends(get_store),
    client: str = Depends(client_id),
):
    items, next_cursor = store.list_creations(client, cursor=cursor, limit=min(max(limit, 1), 100))
    return {"items": items, "nextCursor": next_cursor}


@router.delete("/creations/{job_id}", status_code=204)
def delete_creation(job_id: str, store: Store = Depends(get_store), client: str = Depends(client_id)):
    job = store.get_job(job_id)
    if not job or job.get("clientId") != client:
        raise HTTPException(404, "Creation not found")
    store.delete_creation(client, job_id)
    shutil.rmtree(get_settings().outputs_dir / job_id, ignore_errors=True)
    return Response(status_code=204)


@router.post("/devices", status_code=204)
def register_device(req: RegisterDeviceRequest, store: Store = Depends(get_store), client: str = Depends(client_id)):
    store.add_device(client, req.pushToken)
    return Response(status_code=204)
