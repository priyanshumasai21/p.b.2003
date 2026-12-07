# Build context: ./services
# GPU (default):  nvidia/cuda runtime + CUDA 12.4 PyTorch wheels
# CPU override:   see docker-compose.cpu.yml (BASE_IMAGE=python:3.11-slim-bookworm, TORCH_INDEX=.../cpu)
ARG BASE_IMAGE=nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04
FROM ${BASE_IMAGE}

ARG TORCH_INDEX=https://download.pytorch.org/whl/cu124
# Space-separated list of upstream repos to clone into /opt/repos (each gets its own venv).
ARG PB_REPOS="wan liveportrait sadtalker wav2lip rife codeformer"

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    NVIDIA_DRIVER_CAPABILITIES=compute,utility,video \
    PYTHONPATH=/srv/common:/srv/worker \
    VIRTUAL_ENV=/opt/venv \
    PATH=/opt/venv/bin:$PATH \
    HF_HOME=/models/hf \
    U2NET_HOME=/models/rembg \
    INSIGHTFACE_HOME=/models/insightface

RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 python3-venv python3-dev python3-pip build-essential git git-lfs curl ca-certificates \
      ffmpeg libgl1 libglib2.0-0 libsm6 libxext6 fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*

RUN python3 -m venv /opt/venv && pip install --upgrade pip wheel setuptools

# PyTorch first (CUDA or CPU wheels)
RUN pip install torch==2.5.1 torchvision==0.20.1 torchaudio==2.5.1 --index-url ${TORCH_INDEX}

WORKDIR /srv/worker
COPY gpu-worker/requirements.txt .
RUN pip install -r requirements.txt \
 # basicsr 1.4.2 imports a module that torchvision>=0.17 removed — patch it in place
 && sed -i 's/from torchvision.transforms.functional_tensor import rgb_to_grayscale/from torchvision.transforms.functional import rgb_to_grayscale/' \
      /opt/venv/lib/python3*/site-packages/basicsr/data/degradations.py

# Upstream research repos in isolated venvs (avoids their conflicting dependency pins)
COPY gpu-worker/scripts /srv/worker/scripts
RUN bash /srv/worker/scripts/setup_repos.sh ${PB_REPOS}

COPY common /srv/common
COPY gpu-worker /srv/worker

RUN useradd -m -u 1000 pb && mkdir -p /data /models && chown -R pb:pb /data /models /opt/repos
USER pb

# Downloads missing model weights into the /models volume on first boot, then starts Celery.
CMD ["bash", "/srv/worker/scripts/entrypoint.sh"]
