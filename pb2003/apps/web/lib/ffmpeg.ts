"use client";

/**
 * ffmpeg.wasm helpers for instant client-side trimming & previews — no round-trip to the GPU worker.
 * Uses the single-threaded core so it works without COOP/COEP cross-origin isolation headers.
 */
import type { FFmpeg } from "@ffmpeg/ffmpeg";

const CORE = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";
let instance: Promise<FFmpeg> | null = null;

export function loadFFmpeg(onLog?: (msg: string) => void): Promise<FFmpeg> {
  if (!instance) {
    instance = (async () => {
      const [{ FFmpeg }, { toBlobURL }] = await Promise.all([import("@ffmpeg/ffmpeg"), import("@ffmpeg/util")]);
      const ff = new FFmpeg();
      if (onLog) ff.on("log", ({ message }) => onLog(message));
      await ff.load({
        coreURL: await toBlobURL(`${CORE}/ffmpeg-core.js`, "text/javascript"),
        wasmURL: await toBlobURL(`${CORE}/ffmpeg-core.wasm`, "application/wasm"),
      });
      return ff;
    })().catch((e) => {
      instance = null;
      throw e;
    });
  }
  return instance;
}

/** Lossless (stream-copy) trim — near-instant, keyframe-accurate. */
export async function trimClip(
  file: File,
  start: number,
  end: number,
  onProgress?: (p: number) => void,
): Promise<File> {
  const ff = await loadFFmpeg();
  const { fetchFile } = await import("@ffmpeg/util");
  const ext = file.name.split(".").pop()?.toLowerCase() || "mp4";
  const input = `in.${ext}`;
  const output = `trim.${ext}`;
  const handler = ({ progress }: { progress: number }) => onProgress?.(Math.min(1, Math.max(0, progress)));
  ff.on("progress", handler);
  try {
    await ff.writeFile(input, await fetchFile(file));
    await ff.exec(["-ss", start.toFixed(3), "-to", end.toFixed(3), "-i", input, "-c", "copy", "-avoid_negative_ts", "1", output]);
    const data = (await ff.readFile(output)) as Uint8Array;
    const base = file.name.replace(/\.[^.]+$/, "");
    return new File([new Uint8Array(data)], `${base}-trim.${ext}`, { type: file.type || "video/mp4" });
  } finally {
    ff.off("progress", handler);
    await Promise.allSettled([ff.deleteFile(input), ff.deleteFile(output)]);
  }
}

/** Grab a poster frame at time t as a JPEG object URL (for timeline thumbnails). */
export async function posterFrame(file: File, t: number): Promise<string> {
  const ff = await loadFFmpeg();
  const { fetchFile } = await import("@ffmpeg/util");
  await ff.writeFile("p.in", await fetchFile(file));
  await ff.exec(["-ss", t.toFixed(2), "-i", "p.in", "-frames:v", "1", "-vf", "scale=320:-2", "p.jpg"]);
  const data = (await ff.readFile("p.jpg")) as Uint8Array;
  await Promise.allSettled([ff.deleteFile("p.in"), ff.deleteFile("p.jpg")]);
  return URL.createObjectURL(new Blob([new Uint8Array(data)], { type: "image/jpeg" }));
}
