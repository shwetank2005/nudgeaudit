import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

const NAV = [
  { href: "/#how", label: "How it works" },
  { href: "/#patterns", label: "Coverage" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#partners", label: "Partners" },
  { href: "/#faq", label: "FAQ" },
];

/** Floating, translucent header that sits over the dark hero. */
export function SiteHeader() {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 px-4 pt-4">
      <div className="pointer-events-auto mx-auto flex h-14 max-w-6xl items-center justify-between rounded-2xl border border-white/10 bg-ink-950/70 pl-4 pr-2 shadow-[0_8px_30px_-12px_rgb(0_0_0/0.5)] backdrop-blur-xl">
        <Link href="/" aria-label="NudgeAudit home">
          <Logo dark />
        </Link>
        <nav className="hidden items-center gap-1 text-[13px] text-white/65 md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-lg px-3 py-1.5 transition-colors hover:bg-white/[0.06] hover:text-white">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <Link href="/account" className="hidden rounded-lg px-3 py-1.5 text-[13px] text-white/65 transition-colors hover:bg-white/[0.06] hover:text-white sm:block">
            Sign in
          </Link>
          <Button asChild size="sm" variant="accent">
            <Link href="/#scan">Free scan</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
