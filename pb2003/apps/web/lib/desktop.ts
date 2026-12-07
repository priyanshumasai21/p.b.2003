"use client";

/** Bridge exposed by apps/desktop/preload.js when the studio runs inside the Electron shell. */
interface DesktopBridge {
  isDesktop: true;
  saveRender: (url: string, suggestedName?: string) => Promise<{ saved: boolean; filePath?: string }>;
  setProgress: (value: number) => void;
  notify: (title: string, body: string) => void;
}

export function desktop(): DesktopBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { pb2003Desktop?: DesktopBridge }).pb2003Desktop;
}
