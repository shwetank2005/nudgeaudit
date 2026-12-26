import Link from "next/link";
import { Logo } from "@/components/logo";
import { site } from "@/lib/site";

const COLS = [
  {
    title: "Product",
    links: [
      { href: "/#scan", label: "Free scan" },
      { href: "/#patterns", label: "Coverage" },
      { href: "/sample-report.pdf", label: "Sample report", external: true },
      { href: "/pricing", label: "Pricing" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About us" },
      { href: "/#partners", label: "Partner programme" },
      { href: "/contact", label: "Contact us" },
      { href: "/terms", label: "Terms" },
      { href: "/privacy", label: "Privacy" },
      { href: "/refund", label: "Refunds and cancellation" },
      { href: "/delivery", label: "Shipping and delivery" },
      { href: "/bot", label: "About our scanner bot" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="bg-white">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 py-16 md:grid-cols-[1.6fr_1fr_1fr]">
        <div className="space-y-4">
          <Logo />
          <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
            Evidence for your yearly dark-pattern self-audit under the Consumer Protection (E-Commerce) Rules, as amended in 2026.
          </p>
          <a className="inline-block text-sm font-medium text-ink hover:text-accent" href={`mailto:${site.contactEmail}`}>
            {site.contactEmail}
          </a>
          <p className="max-w-sm text-sm leading-relaxed text-ink-2">
            NudgeAudit is a brand of Intellipath.
          </p>
        </div>
        {COLS.map((c) => (
          <div key={c.title} className="space-y-3 text-sm">
            <p className="font-mono text-[13px] uppercase tracking-[0.12em] text-ink-2">{c.title}</p>
            {c.links.map((l) =>
              l.external ? (
                <a key={l.href} className="block text-ink-2 transition-colors hover:text-ink" href={l.href}>{l.label}</a>
              ) : (
                <Link key={l.href} className="block text-ink-2 transition-colors hover:text-ink" href={l.href}>{l.label}</Link>
              ),
            )}
          </div>
        ))}
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-6 text-[13px] leading-relaxed text-ink-2 md:flex-row md:justify-between">
          <p className="max-w-3xl">
            NudgeAudit is a self-audit aid. It is not legal advice, not a government certification, and not affiliated with, approved or endorsed by the Central Consumer
            Protection Authority or any government body. You remain responsible for your self-audit and certificate.
          </p>
          <p className="shrink-0">© 2026 NudgeAudit</p>
        </div>
      </div>
    </footer>
  );
}
