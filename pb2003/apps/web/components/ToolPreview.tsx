import type { ToolDefinition } from "@pb2003/shared";

/** Pure-CSS looping previews (see .pv-* in studio-effects.css). Paused until the card is hovered. */
export function ToolPreview({ kind, playing }: { kind: ToolDefinition["preview"]; playing?: boolean }) {
  const cls = `pv pv-${kind === "animate" ? "animate" : kind}${playing ? " is-playing" : ""}`;
  switch (kind) {
    case "animate":
      return (
        <div className={cls} aria-hidden>
          <div className="sky" />
          <div className="hill back" />
          <div className="hill" />
          <div className="frame-ticks" />
        </div>
      );
    case "upscale":
      return (
        <div className={cls} aria-hidden>
          <div className="scene" />
          <div className="scene-sharp" />
          <div className="scan" />
          <span className="pb-mono absolute left-3 top-3 rounded bg-black/50 px-1.5 py-1 text-[0.6rem] text-ink-dim">
            540p → 4K · 30 → 120fps
          </span>
        </div>
      );
    case "swap":
      return (
        <div className={cls} aria-hidden>
          <div className="face a" />
          <div className="face b" />
          <div className="ring" />
        </div>
      );
    case "matte":
      return (
        <div className={cls} aria-hidden>
          <div className="busy" />
          <div className="alpha" />
          <div className="subject" />
        </div>
      );
    case "talk":
      return (
        <div className={cls} aria-hidden>
          <div className="avatar">
            <div className="mouth" />
          </div>
          <div className="eq">
            {Array.from({ length: 14 }, (_, i) => (
              <i key={i} style={{ ["--d" as string]: (i * 7) % 11 }} />
            ))}
          </div>
        </div>
      );
    case "overlay":
      return (
        <div className={cls} aria-hidden>
          <div className="frame" />
          <div className="sticker">LOGO</div>
          <div className="track" />
          <div className="playhead" />
        </div>
      );
    case "cut":
      return (
        <div className={cls} aria-hidden>
          <div className="canvas" />
          <div className="label">16:9 → 9:16 → 1:1</div>
        </div>
      );
  }
}
