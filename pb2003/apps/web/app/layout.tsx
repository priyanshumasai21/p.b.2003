import type { Metadata, Viewport } from "next";
import "@fontsource-variable/syne";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import "../styles/studio-effects.css";
import "./utilities.css";

import { BRAND } from "@pb2003/shared";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: { default: `${BRAND.name} — AI Video & Image Studio`, template: `%s · ${BRAND.name}` },
  description: BRAND.tagline,
  authors: [{ name: BRAND.creator }],
  creator: BRAND.creator,
  applicationName: BRAND.name,
  openGraph: { title: BRAND.name, description: BRAND.tagline, siteName: BRAND.name },
};

export const viewport: Viewport = {
  themeColor: BRAND.colors.obsidian,
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="pb-body flex min-h-dvh flex-col">
        <SiteHeader />
        <main className="flex-1">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
