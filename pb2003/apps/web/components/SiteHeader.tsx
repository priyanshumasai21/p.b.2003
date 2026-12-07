"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Info } from "lucide-react";
import { BRAND } from "@pb2003/shared";
import { AboutModal } from "./AboutModal";

const NAV = [
  { href: "/", label: "Studio" },
  { href: "/studio/enhance", label: "Enhance" },
  { href: "/studio/animate", label: "Animate" },
  { href: "/gallery", label: "My Creations" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const [about, setAbout] = useState(false);

  return (
    <header className="pb-header">
      <div className="mx-auto flex h-16 max-w-studio items-center justify-between gap-6 px-5">
        <Link href="/" className="flex items-center gap-3" aria-label={`${BRAND.name} home`}>
          <span className="pb-logo-mark">PB</span>
          <span className="pb-display text-xl font-bold">{BRAND.name}</span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Primary">
          {NAV.map((n) => {
            const active = n.href === "/" ? pathname === "/" : pathname?.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} className="pb-nav-link" aria-current={active ? "page" : undefined}>
                {n.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <button className="pb-btn pb-btn-ghost !h-9 !px-3" onClick={() => setAbout(true)} aria-label="About P.B.2003">
            <Info size={16} />
            <span className="hidden sm:inline">About</span>
          </button>
          <Link href="/gallery" className="pb-btn pb-btn-primary !h-9 md:hidden">
            Gallery
          </Link>
        </div>
      </div>
      {about && <AboutModal onClose={() => setAbout(false)} />}
    </header>
  );
}
