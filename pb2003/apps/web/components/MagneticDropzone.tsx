"use client";

import { useCallback, useRef, useState } from "react";
import { UploadCloud, ImageIcon, Film, AudioLines } from "lucide-react";
import type { MediaKind } from "@pb2003/shared";
import { clsx } from "clsx";

const ACCEPT: Record<MediaKind, string> = {
  image: "image/*",
  video: "video/*,.mov,.mkv,.gif",
  audio: "audio/*",
};

const ICON: Record<MediaKind, typeof ImageIcon> = { image: ImageIcon, video: Film, audio: AudioLines };

export interface MagneticDropzoneProps {
  label: string;
  hint?: string;
  accepts: MediaKind[];
  multiple?: boolean;
  /** 0..1 while uploading */
  progress?: number;
  error?: string;
  compact?: boolean;
  onFiles: (files: File[]) => void;
}

/**
 * Animated dashed-border upload zone. The inner content is magnetically pulled toward the cursor,
 * the border marches + pulses on drag-over, and it accepts click, keyboard, drag-and-drop and paste.
 */
export function MagneticDropzone({ label, hint, accepts, multiple, progress, error, compact, onFiles }: MagneticDropzoneProps) {
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [over, setOver] = useState(false);

  const kindOk = useCallback(
    (f: File) => {
      const t = f.type.split("/")[0];
      if (accepts.includes(t as MediaKind)) return true;
      // .gif counts as video, .mov sometimes has an empty type
      return /\.(mov|mkv|gif|webm)$/i.test(f.name) && accepts.includes("video");
    },
    [accepts],
  );

  const emit = useCallback(
    (list: FileList | File[] | null) => {
      const files = Array.from(list ?? []).filter(kindOk);
      if (files.length) onFiles(multiple ? files : files.slice(0, 1));
    },
    [kindOk, multiple, onFiles],
  );

  const magnet = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / r.width;
    const dy = (e.clientY - (r.top + r.height / 2)) / r.height;
    el.style.setProperty("--tx", `${dx * 18}px`);
    el.style.setProperty("--ty", `${dy * 14}px`);
  };
  const release = () => {
    ref.current?.style.setProperty("--tx", "0px");
    ref.current?.style.setProperty("--ty", "0px");
  };

  const uploading = progress !== undefined;
  const Icon = accepts.length === 1 ? ICON[accepts[0]] : UploadCloud;

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      aria-label={`${label}. Drop files or press Enter to browse.`}
      className={clsx("dropzone", over && "is-dragover", uploading && "is-uploading", error && "has-error", compact && "!min-h-[7.5rem]")}
      onClick={() => !uploading && input.current?.click()}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), input.current?.click())}
      onPointerMove={magnet}
      onPointerLeave={release}
      onDragEnter={(e) => {
        e.preventDefault();
        depth.current++;
        setOver(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        magnet(e as unknown as React.PointerEvent);
      }}
      onDragLeave={() => {
        if (--depth.current <= 0) {
          depth.current = 0;
          setOver(false);
          release();
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        release();
        emit(e.dataTransfer.files);
      }}
      onPaste={(e) => emit(Array.from(e.clipboardData.files))}
    >
      <input
        ref={input}
        type="file"
        hidden
        multiple={multiple}
        accept={accepts.map((k) => ACCEPT[k]).join(",")}
        onChange={(e) => {
          emit(e.target.files);
          e.target.value = "";
        }}
      />
      <div className="dz-inner">
        <div className="dz-icon">
          <Icon size={22} />
        </div>
        <div className="font-medium text-ink">{over ? "Release to upload" : label}</div>
        <div className="mt-1 text-xs text-ink-faint">
          {error ? <span className="text-danger">{error}</span> : hint ?? `Drag & drop, paste, or click · ${accepts.join(" / ")}`}
        </div>
      </div>
      {uploading && (
        <div className="dz-upload-bar" aria-label="Upload progress">
          <span style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
        </div>
      )}
    </div>
  );
}
