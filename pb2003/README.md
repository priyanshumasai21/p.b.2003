# P.B.2003

**Next-Gen AI Video & Image Studio — Animate, Enhance, Swap & Create.**
Created by **Priyanshu Bhatia**.

![P.B.2003 studio](docs/screenshot-home.png)

A full-stack AI media platform with a responsive Next.js web studio, an Expo (iOS / Android) app, an Electron desktop shell, a FastAPI gateway and a Celery GPU worker that wraps the best open-source pipelines.

```
┌──────────── clients ─────────────┐        ┌──────────── backend ─────────────────────────────────┐
│ apps/web      Next.js 15 + TW    │  HTTP  │ services/api         FastAPI                         │
│ apps/mobile   Expo SDK 53        │ ─────▶ │   /api/v1/assets     upload + ffprobe                │
│ apps/desktop  Electron           │        │   /api/v1/jobs       validate → Celery (Redis)       │
│        ▲                         │   WS   │   /ws/jobs/{id}      Redis pub/sub → WebSocket       │
│        └── packages/shared ◀─────┼─────── │   /media/*           renders + uploads               │
│   (API client, Zustand store,    │        │                                                      │
│    tool catalog, progress hook)  │        │ services/gpu-worker  Celery · CUDA · ONNX · FFmpeg   │
└──────────────────────────────────┘        │   pipelines/ animate · talking_head · overlay ·      │
                                            │              enhance · face_swap · bg_remove · editor│
                                            │ redis                queue + job store + events      │
                                            └──────────────────────────────────────────────────────┘
```

## Features

| Studio | What it does | Wraps |
|---|---|---|
| **Image → Video** | Motion presets, prompt-driven generation, expression/pose transfer; FFmpeg camera-move fallback | [Wan2.1](https://github.com/Wan-Video/Wan2.1) · [ComfyUI-WanVideoWrapper](https://github.com/kijai/ComfyUI-WanVideoWrapper) · [LivePortrait](https://github.com/KlingAIResearch/LivePortrait) |
| **Talking Avatar** | Audio-driven talking heads and lip-sync | [SadTalker](https://github.com/OpenTalker/SadTalker) · [Wav2Lip](https://github.com/Rudrabha/Wav2Lip) |
| **Overlay Studio** | Logos/stickers/images on a video timeline with position, size, opacity, fades | FFmpeg `filter_complex` |
| **Quality Enhancer** | 2×/4× SR up to 4K, de-artifact, low-light, denoise, sharpen, 2×/4× RIFE interpolation — audio preserved | [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) · [video2x](https://github.com/k4yt3x/video2x) · [Practical-RIFE](https://github.com/hzwer/Practical-RIFE) · [upscale-enhance](https://github.com/wengjiyao/upscale-enhance) |
| **Face Swap + Restore** | Single / every-face swap on photos & video, CodeFormer/GFPGAN **fidelity slider**, mandatory consent, AI-disclosure watermark | [facefusion](https://github.com/facefusion/facefusion) · [inswapper](https://github.com/haofanwang/inswapper) · [CodeFormer](https://github.com/sczhou/CodeFormer) · [GFPGAN](https://github.com/TencentARC/GFPGAN) · [roop](https://github.com/s0md3v/sd-webui-roop) |
| **Background Remover** | Image & video cut-outs, colour/blur/media replacement, alpha export (PNG / WebP / ProRes 4444) | [rembg](https://github.com/danielgatis/rembg) · [SAM 2](https://github.com/facebookresearch/sam2) · [sam2removevideobackground](https://github.com/argildotai/sam2removevideobackground) |
| **Smart Editor** | Trim, 16:9 / 9:16 / 1:1 / 4:5 reframing (crop / letterbox / blur-fill), audio denoise, auto-captions (burned or soft, karaoke style), watermark/object erase | FFmpeg · faster-whisper · ffmpeg.wasm (client trim) |

Plus: drag-to-compare **before/after split slider**, **batch queue**, **re-export** of any render to MP4 / MOV / GIF / PNG / WebP with resolution and bitrate presets (no re-inference), **My Creations** gallery, live **WebSocket progress ring** with FPS / frame / ETA / VRAM telemetry, mobile **push notifications** on render-complete, and credit metadata (`artist=Priyanshu Bhatia`, `comment=Created with P.B.2003 • Created by Priyanshu Bhatia`) in every export.

## Live in-browser studio

A version that needs no server runs at the P.B.2003 Studio artifact: https://claude.ai/artifact/Fnw1BmWzAJnFmgfh4azpV8 (private until you share it). It runs Real-ESRGAN upscaling, Robust Video Matting background removal, AI parallax image-to-video, reframe/trim and logo overlays with TensorFlow.js (WebGL) and WebCodecs, so nothing is uploaded. Face swap and talking avatars need the GPU stack below.

## Quick start

```bash
cp .env.example .env

# NVIDIA GPU host (needs nvidia-container-toolkit)
docker compose up --build

# …or anywhere, CPU + FFmpeg fallbacks
docker compose -f docker-compose.yml -f docker-compose.cpu.yml up --build
```

Web studio → http://localhost:3000 · API docs → http://localhost:8000/docs

The first worker start runs `scripts/download_models.sh` into the `model-cache` volume. Every pipeline reports which engine actually ran (`telemetry.engine`): if weights or a GPU are missing it falls back (Lanczos + RIFE-less `minterpolate`, FFmpeg camera moves, still-image + audio), so the whole stack works end-to-end on a laptop and simply gets better on a GPU box. Face swap and background removal have no fake fallback; they error with instructions instead.

### Local development (without Docker)

```bash
# backend
redis-server &
cd services/api && pip install -r requirements.txt
PYTHONPATH=../common:. DATA_DIR=../../data uvicorn app.main:app --reload --port 8000
cd services/gpu-worker && pip install -r requirements.txt     # + torch for your CUDA version
PYTHONPATH=../common:. DATA_DIR=../../data celery -A worker.celery_app:app worker -Q gpu -c 1 --pool=solo

# clients (from repo root)
npm install
npm run dev:web                       # http://localhost:3000
EXPO_PUBLIC_API_URL=http://<LAN-IP>:8000 npm run dev:mobile
npm run dev:desktop                   # Electron, loads PB_WEB_URL (default http://localhost:3000)
```

## Project structure

```
pb2003/
├── docker-compose.yml          web · api · gpu-worker · redis
├── docker-compose.cpu.yml      CPU override
├── .env.example
├── package.json                npm workspaces
├── packages/shared/src/        brand · types · tools catalog · API client · Zustand store · useJobProgress
├── apps/web/
│   ├── styles/studio-effects.css   ← full design system (glass, gradient borders, halos, bento, dropzone, ring, comparator)
│   ├── app/                    / (hero + bento) · /studio/[tool] · /gallery
│   ├── components/             BentoDashboard · MagneticDropzone · SplitScreenComparator · ProgressRing ·
│   │                           Studio · ToolControls · ExportPanel · ClientTrimmer · ToolPreview · AboutModal …
│   └── lib/                    api (XHR upload progress) · ffmpeg.ts (ffmpeg.wasm) · desktop bridge
├── apps/mobile/                Expo Router: home grid · studio (camera/gallery, bottom-sheet controls) · gallery
├── apps/desktop/               Electron: native save dialog, dock/taskbar progress, notifications
└── services/
    ├── common/pb_common/       settings · Redis job/asset store · tool input specs
    ├── api/app/                FastAPI routers: assets · jobs · ws · gallery
    └── gpu-worker/
        ├── worker/             celery_app · tasks · progress · media (FFmpeg) · export · engines · notify
        │   └── pipelines/      animate · talking_head · overlay · enhance · face_swap · bg_remove · editor
        └── scripts/            setup_repos.sh (isolated venvs per upstream repo) · download_models.sh · entrypoint.sh
```

## API

| Method | Path | |
|---|---|---|
| `POST` | `/api/v1/assets` | multipart upload → `{id, url, kind, width, height, duration, fps}` |
| `POST` | `/api/v1/jobs` | `{tool, inputs: {role: assetId}, params, export}` |
| `POST` | `/api/v1/batches` | `{tool, items: [{role: assetId}], params, export}` |
| `GET` / `DELETE` | `/api/v1/jobs/{id}` | status / cancel |
| `POST` | `/api/v1/jobs/{id}/export` | re-encode a finished render in a new format |
| `GET` / `DELETE` | `/api/v1/creations[/{id}]` | gallery (scoped by `X-PB-Client`) |
| `POST` | `/api/v1/devices` | register an Expo push token |
| `WS` | `/ws/jobs/{id}` | `snapshot` → `progress`… → `done` / `error` |

## Models

Weights go to the `/models` volume. Most of them download automatically; a few have to be added by hand:

| Model | How |
|---|---|
| Real-ESRGAN x2/x4, GFPGAN 1.4, SAM 2.1-L | automatic |
| CodeFormer, LivePortrait, SadTalker | automatic, via each repo's own downloader |
| Wan 2.1 I2V-14B-480P (~80 GB) | set `DOWNLOAD_WAN=1` |
| `inswapper_128.onnx` | **manual**: place at `/models/insightface/models/inswapper_128.onnx` or set `INSWAPPER_URL` |
| Wav2Lip `wav2lip_gan.pth`, Practical-RIFE `train_log/` | **manual**: links in each repo's README (hosted on Google Drive / SharePoint) |

Upstream repos pin conflicting PyTorch versions, so `setup_repos.sh` gives each one its own venv in `/opt/venvs/<name>`, and the wrappers call them as subprocesses with tqdm-progress parsing. To skip some, build with `--build-arg PB_REPOS="liveportrait rife codeformer"`.

**VRAM:** Wan 2.1 14B needs about 24 GB with `WAN_LOW_VRAM=1` (offload + T5 on CPU). Real-ESRGAN 4× on 4K frames: set `REALESRGAN_TILE=400` on GPUs under 12 GB.

## Licensing & responsible use ⚠️

Check each upstream license before any commercial deployment. Several are **non-commercial**: the InsightFace `inswapper_128` model and `buffalo_l` detector, CodeFormer (S-Lab License 1.0) and the Wav2Lip pretrained models. Wan 2.1, Real-ESRGAN, GFPGAN, rembg and SAM 2 are under permissive licenses, but verify for your use.

Face swap is gated on both sides. The API rejects jobs without `consent: true` (`FACE_SWAP_REQUIRE_CONSENT`), and the worker checks again. The AI-disclosure watermark is on by default; `FACE_SWAP_FORCE_WATERMARK=true` makes it mandatory. Face-swap, animate and talking-head exports also carry `description=Contains AI-generated or AI-altered content` metadata.

## Going live

Full steps are in the deploy guide (https://claude.ai/artifact/7MoT9uasxqWjJRY4yMdVHg). In short:

```bash
# GPU server, with DOMAIN + ACME_EMAIL set in .env and DNS for DOMAIN and api.DOMAIN
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build   # adds Caddy + HTTPS

# Android APK (cloud build, no Android Studio needed)
npm install -g eas-cli && cd apps/mobile && eas login && eas init
eas build -p android --profile preview     # → installable APK link + QR code
```

In the app, tap **Server** and enter `https://api.yourdomain.com`; one APK works with any deployment. Desktop builds read `pbWebUrl` from `apps/desktop/package.json`.

## Production notes

- `X-PB-Client` is an anonymous per-device id. Put real auth (OAuth/JWT) in front for multi-user deployments.
- Serve `/media` from object storage or a CDN (S3 + CloudFront, R2) instead of the API container.
- Scale horizontally with one `gpu-worker` replica per GPU (`CELERY_CONCURRENCY=1`). Jobs are `acks_late`, so a crashed worker's job is re-queued.

---

© 2026 P.B.2003 • Created by Priyanshu Bhatia
