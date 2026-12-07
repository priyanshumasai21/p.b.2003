"""P.B.2003 API — Next-Gen AI Video & Image Studio. Created by Priyanshu Bhatia."""

from __future__ import annotations

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from pb_common import BRAND_NAME, CREATOR, CREDIT_LINE, TAGLINE, VERSION
from pb_common.jobs import Store
from pb_common.settings import get_settings

from .deps import get_store
from .routers import assets, gallery, jobs, ws

settings = get_settings()

app = FastAPI(
    title=f"{BRAND_NAME} API",
    version=VERSION,
    description=f"{TAGLINE}\n\n{CREDIT_LINE}",
    contact={"name": CREATOR},
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.allowed_origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Range", "Accept-Ranges"],
)

app.include_router(assets.router)
app.include_router(jobs.router)
app.include_router(gallery.router)
app.include_router(ws.router)

# Uploaded and rendered media. In production put a CDN / nginx in front of this.
app.mount("/media", StaticFiles(directory=settings.data_dir, check_dir=True), name="media")


@app.middleware("http")
async def credit_header(request, call_next):
    response = await call_next(request)
    response.headers["X-Powered-By"] = f"{BRAND_NAME} - {CREDIT_LINE}"  # headers must be latin-1
    return response


@app.get("/api/v1/health", tags=["system"])
def health():
    return {"ok": True}


@app.get("/api/v1/about", tags=["system"])
def about(store: Store = Depends(get_store)):
    engines = store.engines()
    return {
        "name": BRAND_NAME,
        "creator": CREATOR,
        "tagline": TAGLINE,
        "version": VERSION,
        "gpu": engines.get("cuda", False),
        "engines": engines,
    }
