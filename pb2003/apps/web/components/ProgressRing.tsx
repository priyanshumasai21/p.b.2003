"use client";

import type { Job } from "@pb2003/shared";
import { statusLabel, telemetryLine } from "@pb2003/shared";

/** Live WebSocket progress ring with a rotating comet while the GPU is busy. */
export function ProgressRing({ job, size = 184, connected }: { job?: Job; size?: number; connected?: boolean }) {
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = job?.status === "succeeded" ? 1 : job?.progress ?? 0;
  const state =
    job?.status === "running" || job?.status === "queued"
      ? "is-running"
      : job?.status === "succeeded"
        ? "is-done"
        : job?.status === "failed"
          ? "is-failed"
          : "";
  const t = job?.telemetry;

  return (
    <div className="flex flex-col items-center gap-5">
      <div
        className={`progress-ring ${state}`}
        style={{ ["--size" as string]: `${size}px` }}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p * 100)}
        aria-label={statusLabel(job)}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <defs>
            <linearGradient id="pb-ring-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#00F5D4" />
              <stop offset="100%" stopColor="#9D4EDD" />
            </linearGradient>
          </defs>
          <circle className="track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
          <circle
            className="bar"
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeDasharray={c}
            strokeDashoffset={c * (1 - p)}
          />
        </svg>
        <span className="comet" aria-hidden />
        <div className="text-center">
          <div className="value">
            {Math.round(p * 100)}
            <small>%</small>
          </div>
          <div className="pb-mono mt-1.5 max-w-[9rem] truncate text-[0.7rem] text-ink-dim">{statusLabel(job)}</div>
        </div>
      </div>

      {t && (
        <div className="telemetry justify-center" aria-label="Render telemetry">
          {t.engine && (
            <span>
              ENGINE <b>{t.engine}</b>
            </span>
          )}
          {t.resolution && (
            <span>
              RES <b>{t.resolution}</b>
            </span>
          )}
          {t.fps !== undefined && job?.status === "running" && (
            <span>
              <b>{t.fps.toFixed(1)}</b> FPS
            </span>
          )}
          {t.frame !== undefined && t.totalFrames && job?.status === "running" && (
            <span>
              FRAME <b>{t.frame}</b>/{t.totalFrames}
            </span>
          )}
          {t.etaSeconds !== undefined && job?.status === "running" && (
            <span>
              ETA <b>{Math.max(0, Math.round(t.etaSeconds))}s</b>
            </span>
          )}
          {t.gpuMemMb ? (
            <span>
              VRAM <b>{(t.gpuMemMb / 1024).toFixed(1)}</b>GB
            </span>
          ) : null}
        </div>
      )}
      {connected !== undefined && job && job.status !== "succeeded" && job.status !== "failed" && (
        <div className="pb-mono flex items-center gap-2 text-[0.65rem] text-ink-faint">
          <span className="live-dot" style={connected ? undefined : { background: "#5B6478", animation: "none" }} />
          {connected ? "LIVE · WEBSOCKET" : "POLLING"}
        </div>
      )}
      <span className="sr-only">{telemetryLine(t)}</span>
    </div>
  );
}
