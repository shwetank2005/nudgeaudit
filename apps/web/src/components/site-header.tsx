import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

const NAV = [
  { href: "/#how", label: "How it works" },
  { href: "/#patterns", label: "What we check" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#partners", label: "For lawyers and CAs" },
  { href: "/#faq", label: "FAQ" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Link href="/" aria-label="NudgeAudit home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-7 text-sm text-ink-2 md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="hover:text-accent">
              {n.label}
            </Link>
          ))}
        </nav>
        <Button asChild size="sm">
          <Link href="/#scan">Free scan</Link>
        </Button>
      </div>
    </header>
  );
}
