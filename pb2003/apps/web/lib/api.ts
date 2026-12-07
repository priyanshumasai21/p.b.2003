"use client";

import { createApiClient, type Asset } from "@pb2003/shared";

const KEY = "pb2003.clientId";

/** Anonymous per-browser id scoping "My Creations". Replace with real auth for multi-user deployments. */
function clientId(): string {
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = `web_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return "anon";
  }
}

/** XHR upload so the dropzone can show real byte-level progress (fetch can't report upload progress). */
export function uploadWithProgress(file: File, onProgress: (p: number) => void): Promise<Asset> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${api.baseUrl}/api/v1/assets`);
    xhr.setRequestHeader("X-PB-Client", clientId());
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      let body: unknown;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        body = undefined;
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as Asset);
      else reject(new Error((body as { detail?: string } | undefined)?.detail ?? `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Network error — is the API running?"));
    const form = new FormData();
    form.append("file", file, file.name);
    xhr.send(form);
  });
}

export const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000",
  wsUrl: process.env.NEXT_PUBLIC_WS_URL,
  getClientId: clientId,
});
