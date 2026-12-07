#!/usr/bin/env bash
# Fetch model weights into $MODELS_DIR (a persistent docker volume). Safe to re-run: existing files are skipped.
# Some weights are not redistributable or are hosted on Google Drive — those print manual instructions.
set -uo pipefail

M=${MODELS_DIR:-/models}
R=${REPOS_DIR:-/opt/repos}
V=${VENVS_DIR:-/opt/venvs}
mkdir -p "$M"/{realesrgan,gfpgan,insightface/models,sam2,rembg,hf}

# Weight folders that upstream repos expect inside their checkout are symlinked into the
# persistent /models volume so they survive container rebuilds.
persist() { # repo subdir
  local src="$R/$1/$2" dst="$M/repo-weights/$1/$2"
  [ -d "$R/$1" ] || return 0
  mkdir -p "$dst"
  if [ -d "$src" ] && [ ! -L "$src" ]; then cp -rn "$src/." "$dst/" 2>/dev/null || true; rm -rf "$src"; fi
  mkdir -p "$(dirname "$src")"; ln -sfn "$dst" "$src"
}
persist LivePortrait pretrained_weights
persist SadTalker checkpoints
persist SadTalker gfpgan/weights
persist CodeFormer weights
persist Wav2Lip checkpoints
persist Practical-RIFE train_log

fetch() { # url dest
  [ -s "$2" ] && return 0
  echo "↓ $(basename "$2")"
  curl -fL --retry 3 -o "$2.part" "$1" && mv "$2.part" "$2" || { rm -f "$2.part"; echo "  ! failed: $1"; }
}

# ── Real-ESRGAN (xinntao/Real-ESRGAN) ──
fetch https://github.com/xinntao/Real-ESRGAN/releases/download/v0.1.0/RealESRGAN_x4plus.pth   "$M/realesrgan/RealESRGAN_x4plus.pth"
fetch https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.1/RealESRGAN_x2plus.pth   "$M/realesrgan/RealESRGAN_x2plus.pth"
fetch https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesr-general-x4v3.pth "$M/realesrgan/realesr-general-x4v3.pth"

# ── GFPGAN (TencentARC/GFPGAN) ──
fetch https://github.com/TencentARC/GFPGAN/releases/download/v1.3.0/GFPGANv1.4.pth "$M/gfpgan/GFPGANv1.4.pth"

# ── SAM 2.1 (facebookresearch/sam2) ──
fetch https://dl.fbaipublicfiles.com/segment_anything_2/092824/sam2.1_hiera_large.pt "$M/sam2/sam2.1_hiera_large.pt"

# ── InsightFace swapper ──
# inswapper_128.onnx is released for non-commercial research use only and is no longer hosted by InsightFace.
# Place it at $M/insightface/models/inswapper_128.onnx, or set INSWAPPER_URL to a source you are licensed to use.
if [ ! -s "$M/insightface/models/inswapper_128.onnx" ]; then
  if [ -n "${INSWAPPER_URL:-}" ]; then fetch "$INSWAPPER_URL" "$M/insightface/models/inswapper_128.onnx";
  else echo "! inswapper_128.onnx missing — face swap disabled until you add it (see README › Models)"; fi
fi

# ── CodeFormer (sczhou/CodeFormer) ──
if [ -d "$R/CodeFormer" ] && [ ! -s "$R/CodeFormer/weights/CodeFormer/codeformer.pth" ]; then
  (cd "$R/CodeFormer" && "$V/codeformer/bin/python" scripts/download_pretrained_models.py facelib \
                       && "$V/codeformer/bin/python" scripts/download_pretrained_models.py CodeFormer) || true
fi

# ── LivePortrait (HF: KwaiVGI/LivePortrait) ──
if [ -d "$R/LivePortrait" ] && [ ! -d "$R/LivePortrait/pretrained_weights/liveportrait" ]; then
  "$V/liveportrait/bin/huggingface-cli" download KwaiVGI/LivePortrait \
     --local-dir "$R/LivePortrait/pretrained_weights" --exclude "*.git*" "README.md" "docs" || true
fi

# ── SadTalker (OpenTalker/SadTalker) ──
if [ -d "$R/SadTalker" ] && [ ! -s "$R/SadTalker/checkpoints/SadTalker_V0.0.2_256.safetensors" ]; then
  (cd "$R/SadTalker" && bash scripts/download_models.sh) || true
fi

# ── Wan 2.1 I2V (HF: Wan-AI) — ~80 GB; opt-in ──
if [ "${DOWNLOAD_WAN:-0}" = "1" ] && [ ! -d "${WAN_CKPT_DIR:-$M/Wan2.1-I2V-14B-480P}" ]; then
  "$V/wan/bin/huggingface-cli" download Wan-AI/Wan2.1-I2V-14B-480P --local-dir "${WAN_CKPT_DIR:-$M/Wan2.1-I2V-14B-480P}" || true
fi

# ── Manual downloads ──
[ -d "$R/Wav2Lip" ] && [ ! -s "$R/Wav2Lip/checkpoints/wav2lip_gan.pth" ] && \
  echo "! Wav2Lip: download wav2lip_gan.pth from the links in the Wav2Lip README into $R/Wav2Lip/checkpoints/"
[ -d "$R/Practical-RIFE" ] && [ ! -s "$R/Practical-RIFE/train_log/flownet.pkl" ] && \
  echo "! Practical-RIFE: download a v4.x model from the Practical-RIFE README and unzip into $R/Practical-RIFE/train_log/"

echo "Model check complete."
exit 0
