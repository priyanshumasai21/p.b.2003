"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Scissors, Upload } from "lucide-react";
import { formatBytes, formatDuration } from "@pb2003/shared";
import { trimClip } from "@/lib/ffmpeg";
import { Slider } from "./ui";

/**
 * Instant in-browser trim with ffmpeg.wasm (stream copy) before uploading —
 * saves bandwidth and GPU time on long phone clips.
 */
export function ClientTrimmer({ file, onDone, onCancel }: { file: File; onDone: (f: File) => void; onCancel: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  const video = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string>();

  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  const run = async () => {
    setBusy(0);
    setError(undefined);
    try {
      onDone(await trimClip(file, range[0], range[1], setBusy));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Trim failed — uploading the full clip instead may help.");
      setBusy(null);
    }
  };

  return (
    <div className="glass space-y-4 p-4">
      <video
        ref={video}
        src={url}
        className="aspect-video w-full rounded-xl bg-black object-contain"
        controls
        playsInline
        muted
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          setDuration(d);
          setRange([0, d]);
        }}
      />
      <div className="pb-mono flex justify-between text-xs text-ink-dim">
        <span>{file.name}</span>
        <span>
          {formatBytes(file.size)} · {formatDuration(duration)}
        </span>
      </div>
      {duration > 0 && (
        <div className="grid grid-cols-2 gap-4">
          <Slider
            label="In"
            value={range[0]}
            max={duration}
            step={0.1}
            format={formatDuration}
            onChange={(v) => {
              setRange([Math.min(v, range[1] - 0.2), range[1]]);
              if (video.current) video.current.currentTime = v;
            }}
          />
          <Slider
            label="Out"
            value={range[1]}
            max={duration}
            step={0.1}
            format={formatDuration}
            onChange={(v) => {
              setRange([range[0], Math.max(v, range[0] + 0.2)]);
              if (video.current) video.current.currentTime = v;
            }}
          />
        </div>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="pb-btn pb-btn-primary !h-10" disabled={busy !== null || duration === 0} onClick={run}>
          <Scissors size={15} />
          {busy !== null ? `Trimming ${Math.round(busy * 100)}%` : `Trim in browser (${formatDuration(range[1] - range[0])})`}
        </button>
        <button className="pb-btn pb-btn-ghost !h-10" disabled={busy !== null} onClick={() => onDone(file)}>
          <Upload size={15} /> Upload full clip
        </button>
        <button className="pb-btn pb-btn-ghost !h-10" disabled={busy !== null} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
