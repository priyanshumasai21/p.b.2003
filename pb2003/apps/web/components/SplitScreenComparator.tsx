"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronsLeftRight } from "lucide-react";
import { clsx } from "clsx";
import type { MediaKind } from "@pb2003/shared";

export interface SplitScreenComparatorProps {
  before: string;
  after: string;
  beforeKind?: MediaKind;
  afterKind?: MediaKind;
  beforeLabel?: string;
  afterLabel?: string;
  className?: string;
  /** aspect ratio of the frame, e.g. 16/9 */
  aspect?: number;
}

/**
 * Drag-to-compare original vs. AI output. Works with images and videos (videos play in lock-step).
 * Pointer, touch and keyboard (← → Home End) accessible.
 */
export function SplitScreenComparator({
  before,
  after,
  beforeKind = "image",
  afterKind = "image",
  beforeLabel = "Original",
  afterLabel = "P.B.2003",
  className,
  aspect = 16 / 9,
}: SplitScreenComparatorProps) {
  const root = useRef<HTMLDivElement>(null);
  const vBefore = useRef<HTMLVideoElement>(null);
  const vAfter = useRef<HTMLVideoElement>(null);
  const [pos, setPos] = useState(50);
  const [dragging, setDragging] = useState(false);

  const setFromClient = useCallback((clientX: number) => {
    const r = root.current?.getBoundingClientRect();
    if (!r) return;
    setPos(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)));
  }, []);

  // keep two videos in sync: "after" is the master clock
  useEffect(() => {
    const a = vAfter.current;
    const b = vBefore.current;
    if (!a || !b) return;
    const sync = () => {
      if (b.duration && Math.abs(b.currentTime - (a.currentTime % b.duration)) > 0.08) {
        b.currentTime = a.currentTime % b.duration;
      }
    };
    const play = () => void b.play().catch(() => {});
    const pause = () => b.pause();
    a.addEventListener("timeupdate", sync);
    a.addEventListener("seeked", sync);
    a.addEventListener("play", play);
    a.addEventListener("pause", pause);
    return () => {
      a.removeEventListener("timeupdate", sync);
      a.removeEventListener("seeked", sync);
      a.removeEventListener("play", play);
      a.removeEventListener("pause", pause);
    };
  }, [before, after]);

  const media = (src: string, kind: MediaKind, which: "before" | "after") =>
    kind === "video" ? (
      <video
        ref={which === "after" ? vAfter : vBefore}
        className={`layer ${which}`}
        src={src}
        muted={which === "before"}
        loop
        playsInline
        autoPlay
      />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img className={`layer ${which}`} src={src} alt={which === "before" ? beforeLabel : afterLabel} draggable={false} />
    );

  return (
    <div
      ref={root}
      className={clsx("compare glow-halo is-active", dragging && "is-dragging", className)}
      style={{ ["--pos" as string]: `${pos}%`, aspectRatio: String(aspect) }}
      role="slider"
      tabIndex={0}
      aria-label="Before and after comparison"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pos)}
      onPointerDown={(e) => {
        (e.target as Element).setPointerCapture?.(e.pointerId);
        setDragging(true);
        setFromClient(e.clientX);
      }}
      onPointerMove={(e) => dragging && setFromClient(e.clientX)}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 10 : 2;
        if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - step));
        else if (e.key === "ArrowRight") setPos((p) => Math.min(100, p + step));
        else if (e.key === "Home") setPos(0);
        else if (e.key === "End") setPos(100);
        else return;
        e.preventDefault();
      }}
    >
      {media(after, afterKind, "after")}
      {media(before, beforeKind, "before")}
      <div className="divider" />
      <div className="knob">
        <ChevronsLeftRight size={18} />
      </div>
      <span className="tag before" style={{ opacity: pos < 12 ? 0 : 1 }}>
        {beforeLabel}
      </span>
      <span className="tag after" style={{ opacity: pos > 88 ? 0 : 1 }}>
        {afterLabel}
      </span>
    </div>
  );
}
