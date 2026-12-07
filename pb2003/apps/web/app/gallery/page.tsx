"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { TOOLS, type Job, type ToolId } from "@pb2003/shared";
import { api } from "@/lib/api";

const FILTERS: ("all" | ToolId)[] = ["all", ...(Object.keys(TOOLS) as ToolId[])];

export default function GalleryPage() {
  const [items, setItems] = useState<Job[] | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [error, setError] = useState<string>();

  const load = useCallback(async (next?: string) => {
    try {
      const res = await api.listCreations(next);
      setItems((prev) => (next ? [...(prev ?? []), ...res.items] : res.items));
      setCursor(res.nextCursor);
    } catch {
      setError("Couldn't reach the P.B.2003 API.");
      setItems([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (id: string) => {
    await api.deleteCreation(id);
    setItems((prev) => prev?.filter((j) => j.id !== id) ?? null);
  };

  const visible = (items ?? []).filter((j) => filter === "all" || j.tool === filter);

  return (
    <div className="mx-auto max-w-studio px-5 pb-20 pt-10">
      <h1 className="pb-display mb-2 text-5xl font-bold">My Creations</h1>
      <p className="mb-8 text-ink-dim">Every render you&apos;ve made on this device. Open one to compare, re-export or download.</p>

      <div className="mb-8 flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className="pb-btn pb-btn-ghost !h-8 !px-3 text-xs aria-pressed:text-cyan aria-pressed:!shadow-[inset_0_0_0_1px_rgba(0,245,212,.6)]"
          >
            {f === "all" ? "All" : TOOLS[f].short}
          </button>
        ))}
      </div>

      {error && <p className="mb-6 text-sm text-danger">{error}</p>}

      <div className="gallery-grid">
        {items === null &&
          Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="glass overflow-hidden">
              <div className="shimmer aspect-[4/3] !rounded-none" />
              <div className="space-y-2 p-4">
                <div className="shimmer h-3 w-2/3" />
                <div className="shimmer h-3 w-1/3" />
              </div>
            </div>
          ))}

        {visible.map((j) => (
          <article key={j.id} className="gallery-item glass">
            <div className="relative overflow-hidden">
              {j.previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="media" src={api.mediaUrl(j.previewUrl)} alt={`${TOOLS[j.tool].title} result`} loading="lazy" />
              ) : (
                <div className={`media ${j.status === "running" || j.status === "queued" ? "shimmer !rounded-none" : ""}`} />
              )}
              <span
                className={`pb-mono absolute left-3 top-3 rounded-md bg-black/60 px-2 py-1 text-[0.6rem] uppercase backdrop-blur ${
                  j.status === "failed" ? "text-danger" : j.status === "succeeded" ? "text-cyan" : "text-ink-dim"
                }`}
              >
                {j.status === "running" ? `${Math.round(j.progress * 100)}%` : j.status}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 p-4">
              <div className="min-w-0">
                <Link href={`/studio/${j.tool}`} className="font-medium hover:text-cyan">
                  {TOOLS[j.tool].title}
                </Link>
                <div className="pb-mono mt-0.5 truncate text-[0.65rem] text-ink-faint">
                  {new Date(j.createdAt).toLocaleString()} · {j.telemetry?.resolution ?? "—"}
                </div>
              </div>
              <div className="flex flex-none gap-1">
                {j.outputUrl && (
                  <a className="rounded-lg p-2 text-ink-dim hover:bg-white/5 hover:text-cyan" href={api.mediaUrl(j.outputUrl)} download target="_blank" rel="noreferrer" aria-label="Download">
                    <Download size={16} />
                  </a>
                )}
                <button className="rounded-lg p-2 text-ink-dim hover:bg-white/5 hover:text-danger" onClick={() => remove(j.id)} aria-label="Delete">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {items?.length === 0 && !error && (
        <div className="glass mx-auto mt-6 max-w-md p-10 text-center">
          <p className="mb-5 text-ink-dim">Nothing here yet.</p>
          <Link href="/" className="pb-btn pb-btn-primary">
            Open the studio
          </Link>
        </div>
      )}

      {cursor && (
        <div className="mt-10 text-center">
          <button className="pb-btn pb-btn-ghost" onClick={() => load(cursor)}>
            Load more
          </button>
        </div>
      )}
    </div>
  );
}
