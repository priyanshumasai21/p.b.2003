import type { Job, Telemetry } from "./types";

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}

export function formatDuration(s?: number): string {
  if (s === undefined || !isFinite(s)) return "--:--";
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return `${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function telemetryLine(t?: Telemetry): string {
  if (!t) return "";
  const parts: string[] = [];
  if (t.engine) parts.push(t.engine.toUpperCase());
  if (t.resolution) parts.push(t.resolution);
  if (t.fps) parts.push(`${t.fps.toFixed(1)} fps`);
  if (t.frame !== undefined && t.totalFrames) parts.push(`f ${t.frame}/${t.totalFrames}`);
  if (t.etaSeconds !== undefined) parts.push(`ETA ${formatDuration(t.etaSeconds)}`);
  if (t.gpuMemMb) parts.push(`${(t.gpuMemMb / 1024).toFixed(1)} GB VRAM`);
  return parts.join("  ·  ");
}

export function statusLabel(job?: Job): string {
  if (!job) return "Idle";
  switch (job.status) {
    case "queued":
      return "Queued";
    case "running":
      return job.stage ?? "Rendering";
    case "succeeded":
      return "Complete";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
  }
}
