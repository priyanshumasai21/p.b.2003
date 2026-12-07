"use client";

import { Plus, Trash2 } from "lucide-react";
import {
  useStudioStore,
  type AnimateParams,
  type Asset,
  type BgRemoveParams,
  type EditorOp,
  type EditorParams,
  type EnhanceParams,
  type FaceSwapParams,
  type OverlayLayer,
  type OverlayParams,
  type TalkingHeadParams,
  type ToolId,
} from "@pb2003/shared";
import { Field, Segmented, Slider, Toggle } from "./ui";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const sec = (v: number) => `${v.toFixed(1)}s`;

export function ToolControls({ tool, inputs }: { tool: ToolId; inputs: Record<string, Asset[]> }) {
  switch (tool) {
    case "animate":
      return <AnimateControls />;
    case "talking-head":
      return <TalkingHeadControls />;
    case "overlay":
      return <OverlayControls layers={inputs.layer ?? []} duration={inputs.video?.[0]?.duration ?? 10} />;
    case "enhance":
      return <EnhanceControls isVideo={inputs.media?.[0]?.kind === "video"} />;
    case "face-swap":
      return <FaceSwapControls />;
    case "bg-remove":
      return <BgRemoveControls isVideo={inputs.media?.[0]?.kind === "video"} />;
    case "editor":
      return <EditorControls duration={inputs.video?.[0]?.duration ?? 0} />;
  }
}

function useToolParams<K extends ToolId>(tool: K) {
  const params = useStudioStore((s) => s.params[tool]);
  const setParams = useStudioStore((s) => s.setParams);
  return [params, (patch: Partial<typeof params>) => setParams(tool, patch)] as const;
}

/* ─────────── Image → Video ─────────── */
function AnimateControls() {
  const [p, set] = useToolParams("animate");
  const presets: { value: AnimateParams["motionPreset"]; label: string }[] = [
    { value: "subtle-smile", label: "Smile" },
    { value: "nod", label: "Nod" },
    { value: "talk", label: "Talk" },
    { value: "wink", label: "Wink" },
    { value: "zoom-in", label: "Zoom" },
    { value: "pan", label: "Pan" },
    { value: "parallax", label: "Parallax" },
  ];
  return (
    <div className="space-y-6">
      <Segmented
        label="Engine"
        value={p.engine}
        options={[
          { value: "liveportrait", label: "LivePortrait" },
          { value: "wan2.1", label: "Wan 2.1" },
          { value: "fallback", label: "Camera" },
        ]}
        onChange={(engine) => set({ engine })}
        hint={
          p.engine === "wan2.1"
            ? "Generative image-to-video (14B). Prompt describes the motion. Needs a 24 GB+ GPU."
            : p.engine === "liveportrait"
              ? "Transfers expression & head pose from a preset or your driving video."
              : "Cinematic camera moves rendered with FFmpeg — fast, works anywhere."
        }
      />
      {p.engine === "wan2.1" && (
        <Field label="Motion prompt">
          <textarea
            className="pb-input min-h-[5.5rem] resize-y"
            placeholder="e.g. hair gently blowing in the wind, she turns and smiles, golden hour"
            value={p.prompt ?? ""}
            onChange={(e) => set({ prompt: e.target.value })}
          />
        </Field>
      )}
      <Field label="Motion preset">
        <div className="flex flex-wrap gap-1.5">
          {presets.map((o) => (
            <button
              key={o.value}
              type="button"
              aria-pressed={p.motionPreset === o.value}
              onClick={() => set({ motionPreset: o.value })}
              className="pb-btn pb-btn-ghost !h-8 !px-3 text-xs aria-pressed:!shadow-[inset_0_0_0_1px_rgba(0,245,212,.6)] aria-pressed:text-cyan"
            >
              {o.label}
            </button>
          ))}
        </div>
      </Field>
      <Slider label="Duration" value={p.durationSeconds} min={2} max={10} step={1} format={(v) => `${v}s`} onChange={(durationSeconds) => set({ durationSeconds })} />
      <Segmented
        label="Resolution"
        value={p.resolution}
        options={[
          { value: "480p", label: "480p" },
          { value: "720p", label: "720p" },
        ]}
        onChange={(resolution) => set({ resolution })}
      />
    </div>
  );
}

/* ─────────── Talking avatar ─────────── */
function TalkingHeadControls() {
  const [p, set] = useToolParams("talking-head");
  return (
    <div className="space-y-6">
      <Segmented<TalkingHeadParams["engine"]>
        label="Engine"
        value={p.engine}
        options={[
          { value: "sadtalker", label: "SadTalker" },
          { value: "wav2lip", label: "Wav2Lip" },
        ]}
        onChange={(engine) => set({ engine })}
        hint={p.engine === "sadtalker" ? "Full head motion from a single photo." : "Most accurate lip-sync; best on an existing face video."}
      />
      {p.engine === "sadtalker" && (
        <>
          <Slider label="Expression intensity" value={p.expressionScale} min={0.5} max={2} step={0.05} format={(v) => `${v.toFixed(2)}×`} onChange={(expressionScale) => set({ expressionScale })} />
          <Toggle label="Still head" description="Lips and eyes only — no head movement" checked={p.still} onChange={(still) => set({ still })} />
        </>
      )}
      <Toggle label="Face enhancement" description="GFPGAN pass for sharper teeth and eyes" checked={p.enhanceFace} onChange={(enhanceFace) => set({ enhanceFace })} />
    </div>
  );
}

/* ─────────── Overlay timeline ─────────── */
function OverlayControls({ layers, duration }: { layers: Asset[]; duration: number }) {
  const [p, set] = useToolParams("overlay");
  const timeline: OverlayLayer[] = layers.map(
    (a, i) =>
      (p as OverlayParams).layers.find((l) => l.assetId === a.id) ?? {
        assetId: a.id,
        x: 0.74,
        y: 0.05 + i * 0.15,
        width: 0.2,
        start: 0,
        end: duration,
        opacity: 0.9,
        fadeSeconds: 0.4,
      },
  );
  const update = (assetId: string, patch: Partial<OverlayLayer>) =>
    set({ layers: timeline.map((l) => (l.assetId === assetId ? { ...l, ...patch } : l)) });

  if (!layers.length) return <p className="text-sm text-ink-faint">Add overlay images to place them on the timeline.</p>;
  return (
    <div className="space-y-5">
      {timeline.map((l, i) => (
        <div key={l.assetId} className="glass space-y-4 p-4">
          <div className="pb-label">Layer {i + 1}</div>
          <div className="relative h-7 rounded-md bg-white/5" aria-label="Layer timing">
            <div
              className="absolute inset-y-1 rounded bg-gradient-to-r from-cyan/70 to-violet/80"
              style={{ left: `${(l.start / Math.max(duration, 0.1)) * 100}%`, right: `${100 - (l.end / Math.max(duration, 0.1)) * 100}%` }}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Slider label="In" value={l.start} min={0} max={duration} step={0.1} format={sec} onChange={(start) => update(l.assetId, { start: Math.min(start, l.end - 0.1) })} />
            <Slider label="Out" value={l.end} min={0} max={duration} step={0.1} format={sec} onChange={(end) => update(l.assetId, { end: Math.max(end, l.start + 0.1) })} />
            <Slider label="X" value={l.x} format={pct} onChange={(x) => update(l.assetId, { x })} />
            <Slider label="Y" value={l.y} format={pct} onChange={(y) => update(l.assetId, { y })} />
            <Slider label="Size" value={l.width} min={0.03} max={1} format={pct} onChange={(width) => update(l.assetId, { width })} />
            <Slider label="Opacity" value={l.opacity} format={pct} onChange={(opacity) => update(l.assetId, { opacity })} />
          </div>
          <Slider label="Fade" value={l.fadeSeconds} min={0} max={2} step={0.1} format={sec} onChange={(fadeSeconds) => update(l.assetId, { fadeSeconds })} />
        </div>
      ))}
    </div>
  );
}

/* ─────────── Enhancer ─────────── */
function EnhanceControls({ isVideo }: { isVideo: boolean }) {
  const [p, set] = useToolParams("enhance");
  return (
    <div className="space-y-6">
      <Segmented<EnhanceParams["scale"]>
        label="Upscale"
        value={p.scale}
        options={[
          { value: 1, label: "Off" },
          { value: 2, label: "2×" },
          { value: 4, label: "4×" },
        ]}
        onChange={(scale) => set({ scale })}
      />
      <Segmented<EnhanceParams["maxResolution"]>
        label="Output cap"
        value={p.maxResolution}
        options={[
          { value: "1080p", label: "1080p" },
          { value: "1440p", label: "1440p" },
          { value: "2160p", label: "4K" },
        ]}
        onChange={(maxResolution) => set({ maxResolution })}
      />
      {isVideo && (
        <Segmented<EnhanceParams["interpolate"]>
          label="Frame interpolation (RIFE)"
          value={p.interpolate}
          options={[
            { value: 1, label: "Off" },
            { value: 2, label: "2× FPS" },
            { value: 4, label: "4× FPS" },
          ]}
          onChange={(interpolate) => set({ interpolate })}
          hint="30 fps → 60 / 120 fps. Original audio is preserved."
        />
      )}
      <Slider label="Denoise" value={p.denoise} format={pct} onChange={(denoise) => set({ denoise })} />
      <Slider label="Sharpen detail" value={p.sharpen} format={pct} onChange={(sharpen) => set({ sharpen })} />
      <div className="space-y-4">
        <Toggle label="Remove compression artifacts" checked={p.deArtifact} onChange={(deArtifact) => set({ deArtifact })} />
        <Toggle label="Low-light boost" checked={p.lowLight} onChange={(lowLight) => set({ lowLight })} />
        <Toggle label="Face enhancement" description="GFPGAN on detected faces" checked={p.faceEnhance} onChange={(faceEnhance) => set({ faceEnhance })} />
      </div>
      {isVideo && (
        <Segmented<EnhanceParams["engine"]>
          label="SR engine"
          value={p.engine}
          options={[
            { value: "realesrgan", label: "Real-ESRGAN" },
            { value: "video2x", label: "video2x" },
            { value: "fallback", label: "Lanczos" },
          ]}
          onChange={(engine) => set({ engine })}
        />
      )}
    </div>
  );
}

/* ─────────── Face swap ─────────── */
function FaceSwapControls() {
  const [p, set] = useToolParams("face-swap");
  return (
    <div className="space-y-6">
      <Segmented<FaceSwapParams["mode"]>
        label="Faces"
        value={p.mode === "map" ? "single" : p.mode}
        options={[
          { value: "single", label: "Largest face" },
          { value: "all", label: "Every face" },
        ]}
        onChange={(mode) => set({ mode })}
      />
      <Segmented<FaceSwapParams["restore"]>
        label="Face restoration"
        value={p.restore}
        options={[
          { value: "codeformer", label: "CodeFormer" },
          { value: "gfpgan", label: "GFPGAN" },
          { value: "none", label: "None" },
        ]}
        onChange={(restore) => set({ restore })}
      />
      {p.restore !== "none" && (
        <Slider
          label="Restoration fidelity"
          value={p.fidelity}
          format={(v) => v.toFixed(2)}
          onChange={(fidelity) => set({ fidelity })}
          hint="Lower = stronger restoration (smoother skin, more hallucinated detail). Higher = closer to the swapped identity & original lighting."
        />
      )}
      <div className="space-y-4 rounded-2xl border border-violet/40 bg-violet/10 p-4">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 flex-none accent-[#00F5D4]"
            checked={p.consent}
            onChange={(e) => set({ consent: e.target.checked })}
          />
          <span className="text-sm leading-relaxed text-ink">
            I confirm I have permission from every person whose face appears in the source and target media, and I
            won&apos;t use the result to deceive, harass or impersonate anyone.
          </span>
        </label>
        <Toggle
          label="AI-disclosure watermark"
          description="Burns in “AI-generated • P.B.2003” and writes disclosure metadata"
          checked={p.watermark}
          onChange={(watermark) => set({ watermark })}
        />
      </div>
    </div>
  );
}

/* ─────────── Background remover ─────────── */
function BgRemoveControls({ isVideo }: { isVideo: boolean }) {
  const [p, set] = useToolParams("bg-remove");
  return (
    <div className="space-y-6">
      {isVideo && (
        <Segmented<BgRemoveParams["engine"]>
          label="Engine"
          value={p.engine}
          options={[
            { value: "rembg", label: "rembg (per frame)" },
            { value: "sam2", label: "SAM 2 (tracked)" },
          ]}
          onChange={(engine) => set({ engine })}
          hint={p.engine === "sam2" ? "Tracks the subject at the centre of the first frame through the clip — no flicker." : undefined}
        />
      )}
      {p.engine === "rembg" && (
        <Segmented<BgRemoveParams["model"]>
          label="Model"
          value={p.model}
          options={[
            { value: "isnet-general-use", label: "General" },
            { value: "u2net_human_seg", label: "People" },
            { value: "birefnet-general", label: "Fine hair" },
          ]}
          onChange={(model) => set({ model })}
        />
      )}
      <Segmented<BgRemoveParams["background"]>
        label="Background"
        value={p.background}
        options={[
          { value: "transparent", label: "Alpha" },
          { value: "color", label: "Colour" },
          { value: "blur", label: "Blur" },
          { value: "image", label: "Media" },
        ]}
        onChange={(background) => set({ background })}
        hint={p.background === "transparent" ? "Export as PNG / WebP / MOV (ProRes 4444) to keep transparency." : p.background === "image" ? "Upload a replacement background above." : undefined}
      />
      {p.background === "color" && (
        <Field label="Colour">
          <div className="flex items-center gap-3">
            <input type="color" value={p.color ?? "#00F5D4"} onChange={(e) => set({ color: e.target.value })} className="h-10 w-14 cursor-pointer rounded-lg bg-transparent" />
            <span className="pb-mono text-sm text-ink-dim">{p.color}</span>
          </div>
        </Field>
      )}
    </div>
  );
}

/* ─────────── Smart editor ─────────── */
const OP_LABEL: Record<EditorOp["op"], string> = {
  trim: "Trim",
  aspect: "Reframe",
  "audio-denoise": "Audio cleanup",
  captions: "Auto-captions",
  "remove-region": "Erase object / watermark",
};

const NEW_OP: Record<EditorOp["op"], (d: number) => EditorOp> = {
  trim: (d) => ({ op: "trim", start: 0, end: Math.max(1, d) }),
  aspect: () => ({ op: "aspect", ratio: "9:16", mode: "blur-pad" }),
  "audio-denoise": () => ({ op: "audio-denoise", strength: 0.5 }),
  captions: () => ({ op: "captions", burnIn: true, style: "bold" }),
  "remove-region": () => ({ op: "remove-region", x: 0.82, y: 0.04, w: 0.14, h: 0.08 }),
};

function EditorControls({ duration }: { duration: number }) {
  const [p, set] = useToolParams("editor");
  const ops = (p as EditorParams).ops;
  const update = (i: number, patch: Partial<EditorOp>) =>
    set({ ops: ops.map((o, j) => (j === i ? ({ ...o, ...patch } as EditorOp) : o)) });
  const remove = (i: number) => set({ ops: ops.filter((_, j) => j !== i) });
  const unused = (Object.keys(OP_LABEL) as EditorOp["op"][]).filter((k) => !ops.some((o) => o.op === k));

  return (
    <div className="space-y-4">
      {ops.map((o, i) => (
        <div key={o.op} className="glass space-y-4 p-4">
          <div className="flex items-center justify-between">
            <span className="pb-label">
              {i + 1}. {OP_LABEL[o.op]}
            </span>
            <button type="button" className="text-ink-faint hover:text-danger" onClick={() => remove(i)} aria-label={`Remove ${OP_LABEL[o.op]}`}>
              <Trash2 size={15} />
            </button>
          </div>
          {o.op === "trim" && (
            <div className="grid grid-cols-2 gap-4">
              <Slider label="Start" value={o.start} max={Math.max(duration, 1)} step={0.1} format={sec} onChange={(start) => update(i, { start: Math.min(start, o.end - 0.1) })} />
              <Slider label="End" value={o.end} max={Math.max(duration, 1)} step={0.1} format={sec} onChange={(end) => update(i, { end: Math.max(end, o.start + 0.1) })} />
            </div>
          )}
          {o.op === "aspect" && (
            <>
              <Segmented
                label="Ratio"
                value={o.ratio}
                options={[
                  { value: "9:16", label: "9:16 Reels" },
                  { value: "1:1", label: "1:1" },
                  { value: "4:5", label: "4:5" },
                  { value: "16:9", label: "16:9" },
                ]}
                onChange={(ratio) => update(i, { ratio })}
              />
              <Segmented
                label="Fit"
                value={o.mode}
                options={[
                  { value: "blur-pad", label: "Blur fill" },
                  { value: "crop", label: "Crop" },
                  { value: "pad", label: "Letterbox" },
                ]}
                onChange={(mode) => update(i, { mode })}
              />
            </>
          )}
          {o.op === "audio-denoise" && <Slider label="Strength" value={o.strength} format={pct} onChange={(strength) => update(i, { strength })} />}
          {o.op === "captions" && (
            <>
              <Segmented
                label="Style"
                value={o.style}
                options={[
                  { value: "bold", label: "Bold" },
                  { value: "clean", label: "Clean" },
                  { value: "karaoke", label: "Karaoke" },
                ]}
                onChange={(style) => update(i, { style })}
              />
              <Toggle label="Burn into video" description="Off = soft subtitles track" checked={o.burnIn} onChange={(burnIn) => update(i, { burnIn })} />
            </>
          )}
          {o.op === "remove-region" && (
            <div className="grid grid-cols-2 gap-4">
              <Slider label="X" value={o.x} format={pct} onChange={(x) => update(i, { x })} />
              <Slider label="Y" value={o.y} format={pct} onChange={(y) => update(i, { y })} />
              <Slider label="Width" value={o.w} min={0.01} format={pct} onChange={(w) => update(i, { w })} />
              <Slider label="Height" value={o.h} min={0.01} format={pct} onChange={(h) => update(i, { h })} />
            </div>
          )}
        </div>
      ))}
      {unused.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {unused.map((k) => (
            <button key={k} type="button" className="pb-btn pb-btn-ghost !h-8 !px-3 text-xs" onClick={() => set({ ops: [...ops, NEW_OP[k](duration)] })}>
              <Plus size={13} /> {OP_LABEL[k]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
