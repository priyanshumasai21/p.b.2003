"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { BRAND, TOOL_LIST } from "@pb2003/shared";
import { api } from "@/lib/api";

type About = Awaited<ReturnType<typeof api.about>>;

export function AboutModal({ onClose }: { onClose: () => void }) {
  const [about, setAbout] = useState<About | null>(null);

  useEffect(() => {
    api.about().then(setAbout).catch(() => setAbout(null));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pipelines = Array.from(new Set(TOOL_LIST.flatMap((t) => t.pipelines)));

  return createPortal(
    <div className="pb-modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="pb-modal glass glass-strong p-7"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between">
          <div className="pb-badge">
            <span className="pb-badge-dot">PB</span>
            <span>
              Created by <strong>{BRAND.creator}</strong>
            </span>
          </div>
          <button className="pb-btn pb-btn-ghost !h-9 !w-9 !px-0" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <h2 id="about-title" className="pb-display mb-2 text-4xl font-bold">
          <span className="pb-gradient-text">{BRAND.name}</span>
        </h2>
        <p className="mb-6 text-ink-dim">{BRAND.tagline}</p>

        <div className="mb-6 grid grid-cols-2 gap-3 text-sm">
          <div className="glass p-4">
            <div className="pb-label mb-2">Version</div>
            <div className="pb-mono">{about?.version ?? "—"}</div>
          </div>
          <div className="glass p-4">
            <div className="pb-label mb-2">Render backend</div>
            <div className="pb-mono flex items-center gap-2">
              <span className="live-dot" style={{ background: about?.gpu ? undefined : "#9AA3B5" }} />
              {about ? (about.gpu ? "CUDA GPU" : "CPU / FFmpeg") : "offline"}
            </div>
          </div>
        </div>

        <div className="pb-label mb-3">Open-source pipelines</div>
        <div className="flex flex-wrap gap-1.5">
          {pipelines.map((p) => (
            <span key={p} className="pb-mono rounded-md bg-white/5 px-2 py-1 text-[0.7rem] text-ink-dim">
              {p}
            </span>
          ))}
        </div>

        <p className="pb-mono mt-7 text-xs text-ink-faint">{BRAND.footer}</p>
      </div>
    </div>,
    document.body,
  );
}
