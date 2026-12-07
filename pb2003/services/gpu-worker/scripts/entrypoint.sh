#!/usr/bin/env bash
set -euo pipefail
echo "▶ P.B.2003 GPU worker • Created by Priyanshu Bhatia"
if [ "${SKIP_MODEL_DOWNLOAD:-0}" != "1" ]; then
  bash /srv/worker/scripts/download_models.sh
fi
exec celery -A worker.celery_app:app worker \
  --loglevel="${LOG_LEVEL:-INFO}" \
  --queues=gpu \
  --concurrency="${CELERY_CONCURRENCY:-1}" \
  --prefetch-multiplier=1 \
  --hostname="gpu@%h"
