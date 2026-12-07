/** Tool identifiers — one per studio. Mirrors `pb_common.tools.TOOL_IDS` in the backend. */
export type ToolId =
  | "animate"
  | "talking-head"
  | "overlay"
  | "enhance"
  | "face-swap"
  | "bg-remove"
  | "editor";

export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export type MediaKind = "image" | "video" | "audio";

export type ExportFormat = "mp4" | "mov" | "gif" | "png" | "webp";

export interface Asset {
  id: string;
  url: string;
  kind: MediaKind;
  mime: string;
  filename: string;
  width?: number;
  height?: number;
  duration?: number;
  fps?: number;
  sizeBytes: number;
}

export interface Telemetry {
  engine?: string;
  device?: string;
  fps?: number;
  resolution?: string;
  frame?: number;
  totalFrames?: number;
  etaSeconds?: number;
  gpuMemMb?: number;
}

export interface Job {
  id: string;
  tool: ToolId;
  status: JobStatus;
  progress: number; // 0..1
  stage?: string;
  inputs: Record<string, string>; // role -> asset id
  params: Record<string, unknown>;
  outputUrl?: string;
  previewUrl?: string;
  originalUrl?: string; // for before/after comparison
  outputKind?: MediaKind;
  error?: string;
  telemetry?: Telemetry;
  batchId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProgressEvent {
  type: "snapshot" | "progress" | "done" | "error";
  job: Job;
}

export interface ExportOptions {
  format: ExportFormat;
  resolution: "source" | "720p" | "1080p" | "1440p" | "2160p";
  bitrate: "auto" | "8M" | "16M" | "35M" | "60M";
  fps?: number;
}

/* ───────── Per-tool parameter shapes ───────── */

export interface AnimateParams {
  engine: "wan2.1" | "liveportrait" | "fallback";
  prompt?: string;
  motionPreset: "subtle-smile" | "nod" | "talk" | "wink" | "zoom-in" | "pan" | "parallax";
  durationSeconds: number;
  resolution: "480p" | "720p";
  seed?: number;
}

export interface TalkingHeadParams {
  engine: "sadtalker" | "wav2lip";
  still: boolean;
  enhanceFace: boolean;
  expressionScale: number;
}

export interface OverlayLayer {
  assetId: string;
  x: number; // 0..1 relative
  y: number;
  width: number; // 0..1 relative to video width
  start: number;
  end: number;
  opacity: number;
  fadeSeconds: number;
}

export interface OverlayParams {
  layers: OverlayLayer[];
}

export interface EnhanceParams {
  engine: "realesrgan" | "video2x" | "fallback";
  scale: 1 | 2 | 4;
  maxResolution: "1080p" | "1440p" | "2160p";
  denoise: number; // 0..1
  deArtifact: boolean;
  lowLight: boolean;
  sharpen: number; // 0..1
  interpolate: 1 | 2 | 4;
  interpolationEngine: "rife" | "fallback";
  faceEnhance: boolean;
}

export interface FaceSwapParams {
  mode: "single" | "all" | "map";
  faceMap?: { targetIndex: number; sourceAssetId: string }[];
  restore: "codeformer" | "gfpgan" | "none";
  fidelity: number; // 0..1 (CodeFormer w)
  consent: boolean;
  watermark: boolean;
}

export interface BgRemoveParams {
  engine: "rembg" | "sam2";
  model: "isnet-general-use" | "u2net" | "u2net_human_seg" | "birefnet-general";
  background: "transparent" | "color" | "image" | "blur";
  color?: string;
  backgroundAssetId?: string;
  points?: { x: number; y: number; positive: boolean }[];
}

export type EditorOp =
  | { op: "trim"; start: number; end: number }
  | { op: "aspect"; ratio: "16:9" | "9:16" | "1:1" | "4:5"; mode: "crop" | "pad" | "blur-pad" }
  | { op: "audio-denoise"; strength: number }
  | { op: "captions"; burnIn: boolean; language?: string; style: "clean" | "bold" | "karaoke" }
  | { op: "remove-region"; x: number; y: number; w: number; h: number };

export interface EditorParams {
  ops: EditorOp[];
}

export type ToolParams = {
  animate: AnimateParams;
  "talking-head": TalkingHeadParams;
  overlay: OverlayParams;
  enhance: EnhanceParams;
  "face-swap": FaceSwapParams;
  "bg-remove": BgRemoveParams;
  editor: EditorParams;
};
