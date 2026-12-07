import { BRAND } from "@pb2003/shared";

export function SiteFooter() {
  return (
    <footer className="pb-footer">
      <div className="mx-auto flex max-w-studio flex-col items-center justify-between gap-3 px-5 py-5 sm:flex-row">
        <span>{BRAND.footer}</span>
        <span className="flex items-center gap-2">
          <span className="live-dot" aria-hidden />
          Animate · Enhance · Swap · Create
        </span>
      </div>
    </footer>
  );
}
