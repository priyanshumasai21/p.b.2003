import type { ExportOptions, MediaKind, ToolId, ToolParams } from "./types";

export interface InputRole {
  role: string;
  label: string;
  accepts: MediaKind[];
  optional?: boolean;
  hint?: string;
}

export interface ToolDefinition<T extends ToolId = ToolId> {
  id: T;
  title: string;
  short: string;
  blurb: string;
  category: "generate" | "enhance" | "face" | "edit";
  /** Upstream open-source pipelines this tool wraps (shown in UI + README). */
  pipelines: string[];
  inputs: InputRole[];
  defaults: ToolParams[T];
  /** Bento grid footprint on desktop */
  span: "hero" | "wide" | "tall" | "square";
  preview: "animate" | "talk" | "overlay" | "upscale" | "swap" | "matte" | "cut";
  sensitive?: boolean;
}

export const DEFAULT_EXPORT: ExportOptions = {
  format: "mp4",
  resolution: "source",
  bitrate: "auto",
};

export const TOOLS: { [K in ToolId]: ToolDefinition<K> } = {
  animate: {
    id: "animate",
    title: "Image → Video",
    short: "Animate",
    blurb: "Bring stills to life with motion presets, prompt-driven Wan 2.1 generation, or LivePortrait expression transfer.",
    category: "generate",
    pipelines: ["Wan-Video/Wan2.1", "kijai/ComfyUI-WanVideoWrapper", "KlingAIResearch/LivePortrait"],
    inputs: [
      { role: "image", label: "Source image", accepts: ["image"] },
      { role: "driving", label: "Driving video (optional)", accepts: ["video"], optional: true, hint: "LivePortrait copies expression & head pose from this clip" },
    ],
    defaults: { engine: "liveportrait", motionPreset: "subtle-smile", durationSeconds: 5, resolution: "480p", prompt: "" },
    span: "hero",
    preview: "animate",
  },
  "talking-head": {
    id: "talking-head",
    title: "Talking Avatar",
    short: "Lip-Sync",
    blurb: "Audio-driven talking heads with SadTalker or frame-accurate lip-sync with Wav2Lip.",
    category: "generate",
    pipelines: ["OpenTalker/SadTalker", "Rudrabha/Wav2Lip"],
    inputs: [
      { role: "face", label: "Face image or video", accepts: ["image", "video"] },
      { role: "audio", label: "Voice audio", accepts: ["audio", "video"] },
    ],
    defaults: { engine: "sadtalker", still: false, enhanceFace: true, expressionScale: 1 },
    span: "tall",
    preview: "talk",
  },
  overlay: {
    id: "overlay",
    title: "Overlay Studio",
    short: "Overlay",
    blurb: "Composite logos, stickers and images onto video on an FFmpeg timeline with fades and opacity.",
    category: "edit",
    pipelines: ["FFmpeg filter_complex"],
    inputs: [
      { role: "video", label: "Base video", accepts: ["video"] },
      { role: "layer", label: "Overlay images", accepts: ["image"], hint: "Add as many layers as you like" },
    ],
    defaults: { layers: [] },
    span: "square",
    preview: "overlay",
  },
  enhance: {
    id: "enhance",
    title: "Quality Enhancer",
    short: "Upscale + FPS",
    blurb: "2×/4× super-resolution up to 4K, artifact & low-light cleanup, and RIFE frame interpolation to 60/120 fps — audio preserved.",
    category: "enhance",
    pipelines: ["xinntao/Real-ESRGAN", "k4yt3x/video2x", "hzwer/Practical-RIFE", "wengjiyao/upscale-enhance"],
    inputs: [{ role: "media", label: "Image or video", accepts: ["image", "video"] }],
    defaults: {
      engine: "realesrgan",
      scale: 2,
      maxResolution: "2160p",
      denoise: 0.3,
      deArtifact: true,
      lowLight: false,
      sharpen: 0.25,
      interpolate: 1,
      interpolationEngine: "rife",
      faceEnhance: false,
    },
    span: "wide",
    preview: "upscale",
  },
  "face-swap": {
    id: "face-swap",
    title: "Face Swap + Restore",
    short: "Face Swap",
    blurb: "Single or multi-face swaps across photos and video, blended with a CodeFormer / GFPGAN fidelity slider.",
    category: "face",
    pipelines: ["facefusion/facefusion", "haofanwang/inswapper", "sczhou/CodeFormer", "TencentARC/GFPGAN", "s0md3v/sd-webui-roop"],
    inputs: [
      { role: "source", label: "Source face", accepts: ["image"] },
      { role: "target", label: "Target photo or video", accepts: ["image", "video"] },
    ],
    defaults: { mode: "single", restore: "codeformer", fidelity: 0.7, consent: false, watermark: true },
    span: "tall",
    preview: "swap",
    sensitive: true,
  },
  "bg-remove": {
    id: "bg-remove",
    title: "Background Remover",
    short: "Green Screen",
    blurb: "One-click subject isolation with rembg or SAM 2 video tracking. Replace, blur, or export with alpha.",
    category: "edit",
    pipelines: ["danielgatis/rembg", "facebookresearch/sam2", "argildotai/sam2removevideobackground"],
    inputs: [
      { role: "media", label: "Image or video", accepts: ["image", "video"] },
      { role: "background", label: "New background (optional)", accepts: ["image", "video"], optional: true },
    ],
    defaults: { engine: "rembg", model: "isnet-general-use", background: "transparent", color: "#00F5D4" },
    span: "wide",
    preview: "matte",
  },
  editor: {
    id: "editor",
    title: "Smart Editor",
    short: "Editor",
    blurb: "Trim, reframe for Reels/Shorts, denoise audio, auto-caption, and erase watermarks or objects.",
    category: "edit",
    pipelines: ["FFmpeg", "faster-whisper", "ffmpeg.wasm (client previews)"],
    inputs: [{ role: "video", label: "Video", accepts: ["video"] }],
    defaults: { ops: [{ op: "aspect", ratio: "9:16", mode: "blur-pad" }] },
    span: "square",
    preview: "cut",
  },
};

export const TOOL_LIST = Object.values(TOOLS) as ToolDefinition[];

export function isToolId(v: string): v is ToolId {
  return v in TOOLS;
}
