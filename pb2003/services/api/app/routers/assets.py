from __future__ import annotations

from pathlib import Path

import aiofiles
from fastapi import APIRouter, Depends, HTTPException, UploadFile
from starlette.concurrency import run_in_threadpool

from pb_common.jobs import Store, new_id
from pb_common.settings import get_settings

from ..deps import client_id, get_store
from ..media_probe import guess_mime, kind_for, probe

router = APIRouter(prefix="/api/v1/assets", tags=["assets"])

CHUNK = 1024 * 1024


@router.post("", status_code=201)
async def upload_asset(
    file: UploadFile,
    store: Store = Depends(get_store),
    client: str = Depends(client_id),
):
    s = get_settings()
    filename = Path(file.filename or "upload").name
    mime = file.content_type if file.content_type not in (None, "", "application/octet-stream") else guess_mime(filename)
    kind = kind_for(filename, mime)
    if kind is None:
        raise HTTPException(415, f"Unsupported file type: {filename}")

    asset_id = new_id("ast")
    ext = Path(filename).suffix.lower() or {"image": ".png", "video": ".mp4", "audio": ".wav"}[kind]
    dest = s.uploads_dir / f"{asset_id}{ext}"
    limit = s.max_upload_mb * 1024 * 1024
    size = 0

    async with aiofiles.open(dest, "wb") as out:
        while chunk := await file.read(CHUNK):
            size += len(chunk)
            if size > limit:
                await out.close()
                dest.unlink(missing_ok=True)
                raise HTTPException(413, f"File exceeds {s.max_upload_mb} MB limit")
            await out.write(chunk)

    meta = await run_in_threadpool(probe, dest, kind)
    if kind in ("video", "audio") and not meta.get("duration") and ext != ".gif":
        dest.unlink(missing_ok=True)
        raise HTTPException(422, "Could not read media — is the file corrupted?")

    asset = {
        "id": asset_id,
        "url": s.media_url(dest),
        "kind": kind,
        "mime": mime,
        "filename": filename,
        "sizeBytes": size,
        "path": str(dest),
        "clientId": client,
        **meta,
    }
    store.save_asset(asset)
    return {k: v for k, v in asset.items() if k not in ("path", "clientId")}
