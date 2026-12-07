import type { Asset, ExportOptions, Job, ToolId } from "./types";

/** Web passes a File/Blob; React Native passes `{ uri, name, type }`. */
export type UploadSource = Blob | { uri: string; name: string; type: string };

export interface CreateJobRequest {
  tool: ToolId;
  inputs: Record<string, string>;
  params: Record<string, unknown>;
  export: ExportOptions;
}

export interface CreateBatchRequest {
  tool: ToolId;
  items: Record<string, string>[];
  params: Record<string, unknown>;
  export: ExportOptions;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public detail?: unknown) {
    super(message);
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  wsUrl?: string;
  /** Optional per-device id so "My Creations" is scoped without full auth. */
  getClientId?: () => string | Promise<string>;
}

export function createApiClient(opts: ApiClientOptions) {
  const base = opts.baseUrl.replace(/\/$/, "");
  const wsBase = (opts.wsUrl ?? base.replace(/^http/, "ws")).replace(/\/$/, "");

  async function headers(extra?: Record<string, string>) {
    const h: Record<string, string> = { ...extra };
    if (opts.getClientId) h["X-PB-Client"] = await opts.getClientId();
    return h;
  }

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: { ...(await headers()), ...(init.headers as Record<string, string>) },
    });
    if (!res.ok) {
      let detail: unknown;
      try {
        detail = await res.json();
      } catch {
        /* ignore */
      }
      const msg =
        (detail as { detail?: string } | undefined)?.detail ?? `${res.status} ${res.statusText}`;
      throw new ApiError(res.status, typeof msg === "string" ? msg : JSON.stringify(msg), detail);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  const json = (body: unknown): RequestInit => ({
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });

  return {
    baseUrl: base,

    /** Resolve a server-relative media path to an absolute URL. */
    mediaUrl(path?: string) {
      if (!path) return undefined;
      return path.startsWith("http") ? path : `${base}${path}`;
    },

    async upload(file: UploadSource, filename?: string): Promise<Asset> {
      const form = new FormData();
      if (typeof Blob !== "undefined" && file instanceof Blob) {
        form.append("file", file, filename ?? (file as File).name ?? "upload");
      } else {
        // React Native FormData accepts this shape
        form.append("file", file as unknown as Blob);
      }
      return request<Asset>("/api/v1/assets", { method: "POST", body: form });
    },

    createJob: (req: CreateJobRequest) => request<Job>("/api/v1/jobs", json(req)),
    createBatch: (req: CreateBatchRequest) =>
      request<{ batchId: string; jobs: Job[] }>("/api/v1/batches", json(req)),
    getJob: (id: string) => request<Job>(`/api/v1/jobs/${id}`),
    cancelJob: (id: string) => request<Job>(`/api/v1/jobs/${id}`, { method: "DELETE" }),
    listCreations: (cursor?: string) =>
      request<{ items: Job[]; nextCursor?: string }>(
        `/api/v1/creations${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
      ),
    deleteCreation: (id: string) => request<void>(`/api/v1/creations/${id}`, { method: "DELETE" }),
    reexport: (id: string, exp: ExportOptions) => request<Job>(`/api/v1/jobs/${id}/export`, json(exp)),
    registerDevice: (pushToken: string, platform: string) =>
      request<void>("/api/v1/devices", json({ pushToken, platform })),
    about: () =>
      request<{ name: string; creator: string; version: string; gpu: boolean; engines: Record<string, boolean> }>(
        "/api/v1/about",
      ),

    jobSocketUrl: (id: string) => `${wsBase}/ws/jobs/${id}`,
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
