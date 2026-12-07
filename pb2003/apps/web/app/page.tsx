import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import { BRAND } from "@pb2003/shared";
import { BentoDashboard } from "@/components/BentoDashboard";

const STATS = [
  { k: "4K", v: "Real-ESRGAN upscale" },
  { k: "120fps", v: "RIFE interpolation" },
  { k: "α", v: "Alpha-channel export" },
  { k: "Live", v: "WebSocket render telemetry" },
];

export default function Home() {
  return (
    <div className="mx-auto max-w-studio px-5 pb-20 pt-14 md:pt-20">
      <section className="relative mb-14 md:mb-20">
        <div className="pb-badge mb-7">
          <span className="pb-badge-dot">PB</span>
          <span>
            {BRAND.creditLine.replace(BRAND.creator, "")}
            <strong>{BRAND.creator}</strong>
          </span>
        </div>

        <h1 className="pb-display max-w-5xl text-[clamp(3rem,9vw,7.5rem)] font-extrabold">
          <span className="pb-gradient-text">{BRAND.name}</span>
        </h1>
        <p className="mt-6 max-w-2xl font-grotesk text-lg text-ink-dim md:text-xl">
          Next-Gen AI Video &amp; Image Studio —{" "}
          <span className="text-ink">Animate, Enhance, Swap &amp; Create.</span>
        </p>

        <div className="mt-9 flex flex-wrap items-center gap-3">
          <Link href="/studio/animate" className="pb-btn pb-btn-primary !h-12 !px-6">
            <Sparkles size={17} /> Start creating
          </Link>
          <Link href="/studio/enhance" className="pb-btn pb-btn-ghost !h-12 !px-6">
            Enhance a video <ArrowRight size={16} />
          </Link>
        </div>

        <dl className="mt-12 grid max-w-3xl grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4">
          {STATS.map((s) => (
            <div key={s.k}>
              <dt className="pb-mono text-2xl font-semibold text-ink">{s.k}</dt>
              <dd className="mt-1 text-xs text-ink-faint">{s.v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="mb-5 flex items-end justify-between">
        <h2 className="pb-display text-3xl font-bold">Studio</h2>
        <span className="pb-mono hidden text-xs text-ink-faint sm:inline">hover a tool to preview</span>
      </div>
      <BentoDashboard />
    </div>
  );
}
