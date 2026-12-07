"use client";

import Link from "next/link";
import { useCallback } from "react";
import { ArrowUpRight } from "lucide-react";
import { TOOL_LIST, type ToolDefinition } from "@pb2003/shared";
import { ToolPreview } from "./ToolPreview";

const CATEGORY_LABEL: Record<ToolDefinition["category"], string> = {
  generate: "Generate",
  enhance: "Enhance",
  face: "Face",
  edit: "Edit",
};

/** Responsive asymmetric bento grid — each card is a live CSS preview of its transformation. */
export function BentoDashboard() {
  const track = useCallback((e: React.PointerEvent<HTMLAnchorElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  }, []);

  return (
    <section className="bento" aria-label="Studio tools">
      {TOOL_LIST.map((tool, i) => (
        <Link
          key={tool.id}
          href={`/studio/${tool.id}`}
          className={`bento-card glass span-${tool.span}`}
          style={{ ["--i" as string]: i }}
          onPointerMove={track}
        >
          <span className="spotlight" />
          <div className="preview-stage">
            <ToolPreview kind={tool.preview} />
          </div>
          <div className="card-meta">
            <div className="min-w-0">
              <div className="pb-label mb-1.5 flex items-center gap-2">
                {CATEGORY_LABEL[tool.category]}
                {tool.sensitive && <span className="rounded bg-violet/30 px-1.5 py-0.5 text-[0.6rem] text-ink">consent</span>}
              </div>
              <h3 className={`pb-display font-bold ${tool.span === "hero" ? "text-3xl" : "text-xl"}`}>{tool.title}</h3>
              {(tool.span === "hero" || tool.span === "wide" || tool.span === "tall") && (
                <p className="mt-1.5 line-clamp-2 max-w-md text-sm text-ink-dim">{tool.blurb}</p>
              )}
            </div>
            <span className="card-arrow" aria-hidden>
              <ArrowUpRight size={16} />
            </span>
          </div>
        </Link>
      ))}

      {/* closes the 4×4 bento: gallery + batch queue entry point */}
      <Link
        href="/gallery"
        className="bento-card glass span-wide"
        style={{ ["--i" as string]: TOOL_LIST.length }}
        onPointerMove={track}
      >
        <span className="spotlight" />
        <div className="preview-stage grid grid-cols-4 gap-1.5 p-2">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="shimmer" style={{ animationDelay: `${i * 90}ms` }} />
          ))}
        </div>
        <div className="card-meta">
          <div>
            <div className="pb-label mb-1.5">Library</div>
            <h3 className="pb-display text-xl font-bold">My Creations</h3>
            <p className="mt-1.5 text-sm text-ink-dim">Every render, re-exportable to MP4, MOV, GIF, PNG or WebP.</p>
          </div>
          <span className="card-arrow" aria-hidden>
            <ArrowUpRight size={16} />
          </span>
        </div>
      </Link>
    </section>
  );
}
