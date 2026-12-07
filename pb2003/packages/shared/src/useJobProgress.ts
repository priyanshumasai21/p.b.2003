"use client";

import { useEffect, useRef, useState } from "react";
import type { ApiClient } from "./api";
import type { Job, ProgressEvent } from "./types";
import { useStudioStore } from "./store";

const TERMINAL = new Set(["succeeded", "failed", "cancelled"]);

/**
 * Subscribes to the live WebSocket progress stream for a job.
 * Falls back to HTTP polling if the socket cannot connect (e.g. strict proxies).
 */
export function useJobProgress(
  api: ApiClient,
  jobId: string | undefined,
  onDone?: (job: Job) => void,
) {
  const upsertJob = useStudioStore((s) => s.upsertJob);
  const job = useStudioStore((s) => (jobId ? s.jobs[jobId] : undefined));
  const [connected, setConnected] = useState(false);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (!jobId) return;
    let closed = false;
    let ws: WebSocket | undefined;
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    let notified = false;

    const handle = (j: Job) => {
      upsertJob(j);
      if (TERMINAL.has(j.status) && !notified) {
        notified = true;
        doneRef.current?.(j);
        ws?.close();
        if (pollTimer) clearInterval(pollTimer);
      }
    };

    const startPolling = () => {
      if (pollTimer || closed) return;
      pollTimer = setInterval(async () => {
        try {
          handle(await api.getJob(jobId));
        } catch {
          /* transient */
        }
      }, 1500);
    };

    try {
      ws = new WebSocket(api.jobSocketUrl(jobId));
      ws.onopen = () => setConnected(true);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as ProgressEvent | { type: "ping" };
          if (msg.type === "ping" || !("job" in msg) || !msg.job?.id) return;
          handle(msg.job);
        } catch {
          /* ignore malformed */
        }
      };
      ws.onerror = () => startPolling();
      ws.onclose = () => {
        setConnected(false);
        if (!closed && !notified) startPolling();
      };
    } catch {
      startPolling();
    }

    return () => {
      closed = true;
      ws?.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [api, jobId, upsertJob]);

  return { job, connected };
}
