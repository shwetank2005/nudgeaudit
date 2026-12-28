"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/#how", id: "how", label: "How it works" },
  { href: "/#see", id: "see", label: "Examples" },
  { href: "/#sample", id: "sample", label: "Sample report" },
  { href: "/#pricing", id: "pricing", label: "Pricing" },
  { href: "/#trust", id: "trust", label: "Trust" },
  { href: "/#faq", id: "faq", label: "FAQ" },
];

/** Floating header: turns solid on scroll, highlights the section in view, and has a mobile menu. */
export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const pathname = usePathname();
  // Light pages (account, login, legal) sit on a pale background: use the solid bar there.
  // The home page now opens on a light hero, so the bar is solid on every page.
  const solid = true;
  const accountLabel = signedIn ? "Your account" : "Sign in";

  // Re-read on every page change, and when the account page signs in or out.
  useEffect(() => {
    const read = () => setSignedIn(/(?:^|;\s*)na_signed_in=1/.test(document.cookie));
    const t = setTimeout(read, 0);
    window.addEventListener("na-auth", read);
    return () => {
      clearTimeout(t);
      window.removeEventListener("na-auth", read);
    };
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const sections = NAV.map((n) => document.getElementById(n.id)).filter((x): x is HTMLElement => !!x);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    sections.forEach((s) => io.observe(s));
    return () => {
      window.removeEventListener("scroll", onScroll);
      io.disconnect();
    };
  }, []);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-50 px-4 pt-4">
      <div
        className={cn(
          "pointer-events-auto mx-auto max-w-6xl rounded-2xl border pl-4 pr-2 backdrop-blur-xl transition-all duration-300",
          solid ? "border-white/10 bg-ink-950/95 shadow-[0_12px_40px_-12px_rgb(0_0_0/0.6)]" : "border-white/[0.06] bg-ink-950/40",
        )}
      >
        <div className="flex h-14 items-center justify-between">
          <Link href="/" aria-label="NudgeAudit home" onClick={() => setOpen(false)}>
            <Logo dark />
          </Link>
          <nav className="hidden items-center gap-0.5 text-sm text-white/80 lg:flex">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cn("relative rounded-lg px-3 py-1.5 transition-colors hover:bg-white/[0.06] hover:text-white", active === n.id && "text-white")}
              >
                {n.label}
                <span className={cn("absolute inset-x-3 -bottom-px h-px bg-accent-bright transition-opacity", active === n.id ? "opacity-100" : "opacity-0")} />
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <Link href="/account" className="hidden rounded-lg px-3 py-1.5 text-sm text-white/85 transition-colors hover:bg-white/[0.06] hover:text-white sm:block">
              {accountLabel}
            </Link>
            <Button asChild size="sm" variant="accent">
              {site.freeScanOpen || !site.onlinePayment ? (
                <Link href="/#scan" onClick={() => setOpen(false)}>{site.freeScanOpen ? "Free scan" : "Early access"}</Link>
              ) : (
                <a href="/buy?plan=self_audit" onClick={() => setOpen(false)}>Get your audit</a>
              )}
            </Button>
            <button
              className="grid size-9 place-items-center rounded-lg text-white/80 hover:bg-white/[0.08] lg:hidden"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
            >
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>
        <div className={cn("grid transition-all duration-300 lg:hidden", open ? "grid-rows-[1fr] pb-3" : "grid-rows-[0fr]")}>
          <nav className="overflow-hidden">
            <div className="grid gap-0.5 border-t border-white/10 pt-2">
              {[...NAV, { href: "/account", id: "account", label: accountLabel }].map((n) => (
                <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="rounded-lg px-3 py-2.5 text-[15px] text-white/80 hover:bg-white/[0.06] hover:text-white">
                  {n.label}
                </Link>
              ))}
            </div>
          </nav>
        </div>
      </div>
    </header>
  );
}
