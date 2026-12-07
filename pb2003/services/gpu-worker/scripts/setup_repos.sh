#!/usr/bin/env bash
# Clone upstream inference repos into /opt/repos/<name> with an isolated venv in /opt/venvs/<name>.
# Usage: setup_repos.sh wan liveportrait sadtalker wav2lip rife codeformer
set -euo pipefail

REPOS_DIR=${REPOS_DIR:-/opt/repos}
VENVS_DIR=${VENVS_DIR:-/opt/venvs}
TORCH_INDEX=${TORCH_INDEX:-https://download.pytorch.org/whl/cu124}
mkdir -p "$REPOS_DIR" "$VENVS_DIR"

clone() { # name url
  local name=$1 url=$2
  if [ ! -d "$REPOS_DIR/$name/.git" ]; then
    git clone --depth 1 "$url" "$REPOS_DIR/$name"
  fi
}

mkvenv() { # name torch_spec [extra pip args...]
  local name=$1 torch_spec=$2; shift 2
  python3 -m venv "$VENVS_DIR/$name"
  "$VENVS_DIR/$name/bin/pip" install --upgrade pip wheel setuptools
  # shellcheck disable=SC2086
  "$VENVS_DIR/$name/bin/pip" install $torch_spec --index-url "$TORCH_INDEX"
  if [ $# -gt 0 ]; then "$VENVS_DIR/$name/bin/pip" install "$@"; fi
}

for repo in "$@"; do
  case "$repo" in
    wan)
      # Wan-Video/Wan2.1 — Image-to-Video 14B (480P/720P). flash-attn is optional; SDPA is used if absent.
      clone Wan2.1 https://github.com/Wan-Video/Wan2.1.git
      mkvenv wan "torch==2.5.1 torchvision==0.20.1"
      sed '/flash_attn/d' "$REPOS_DIR/Wan2.1/requirements.txt" > /tmp/wan-req.txt
      "$VENVS_DIR/wan/bin/pip" install -r /tmp/wan-req.txt "huggingface_hub[cli]"
      ;;
    liveportrait)
      # KlingAIResearch/LivePortrait — portrait expression & pose animation
      clone LivePortrait https://github.com/KlingAIResearch/LivePortrait.git
      mkvenv liveportrait "torch==2.3.0 torchvision==0.18.0 torchaudio==2.3.0"
      "$VENVS_DIR/liveportrait/bin/pip" install -r "$REPOS_DIR/LivePortrait/requirements_base.txt" onnxruntime-gpu "huggingface_hub[cli]"
      ;;
    sadtalker)
      # OpenTalker/SadTalker — audio-driven 3D talking face
      clone SadTalker https://github.com/OpenTalker/SadTalker.git
      mkvenv sadtalker "torch==2.0.1 torchvision==0.15.2 torchaudio==2.0.2"
      "$VENVS_DIR/sadtalker/bin/pip" install -r "$REPOS_DIR/SadTalker/requirements.txt"
      sed -i 's/from torchvision.transforms.functional_tensor import rgb_to_grayscale/from torchvision.transforms.functional import rgb_to_grayscale/' \
        "$VENVS_DIR"/sadtalker/lib/python3*/site-packages/basicsr/data/degradations.py || true
      ;;
    wav2lip)
      # Rudrabha/Wav2Lip — accurate speech-to-lip sync
      clone Wav2Lip https://github.com/Rudrabha/Wav2Lip.git
      mkvenv wav2lip "torch==2.0.1 torchvision==0.15.2" \
        "librosa==0.9.2" "numpy<1.24" "opencv-python-headless<4.9" tqdm numba
      ;;
    rife)
      # hzwer/Practical-RIFE — frame interpolation (weights go to train_log/, see download_models.sh)
      clone Practical-RIFE https://github.com/hzwer/Practical-RIFE.git
      mkvenv rife "torch==2.5.1 torchvision==0.20.1" "numpy<2" opencv-python-headless tqdm sk-video moviepy
      ;;
    codeformer)
      # sczhou/CodeFormer — face restoration with fidelity weight
      clone CodeFormer https://github.com/sczhou/CodeFormer.git
      mkvenv codeformer "torch==2.5.1 torchvision==0.20.1"
      "$VENVS_DIR/codeformer/bin/pip" install -r "$REPOS_DIR/CodeFormer/requirements.txt"
      (cd "$REPOS_DIR/CodeFormer" && "$VENVS_DIR/codeformer/bin/python" basicsr/setup.py develop) || true
      ;;
    "") ;;
    *) echo "Unknown repo: $repo" >&2; exit 1 ;;
  esac
done

echo "Repos ready in $REPOS_DIR"
