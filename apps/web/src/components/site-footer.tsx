import Link from "next/link";
import { Logo } from "@/components/logo";
import { site } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="bg-ink text-white/70">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.5fr_1fr_1fr]">
        <div className="space-y-4">
          <Logo dark />
          <p className="max-w-sm text-sm leading-relaxed">
            Evidence for your yearly dark-pattern self-audit under the Consumer Protection (E-Commerce) Rules, as amended in 2026.
          </p>
        </div>
        <div className="space-y-2 text-sm">
          <p className="font-semibold text-white">Product</p>
          <Link className="block hover:text-white" href="/#scan">Free scan</Link>
          <a className="block hover:text-white" href="/sample-report.pdf">Sample report (PDF)</a>
          <Link className="block hover:text-white" href="/#pricing">Pricing</Link>
          <Link className="block hover:text-white" href="/#partners">Partner programme</Link>
        </div>
        <div className="space-y-2 text-sm">
          <p className="font-semibold text-white">Company</p>
          <a className="block hover:text-white" href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
          <Link className="block hover:text-white" href="/privacy">Privacy</Link>
          <Link className="block hover:text-white" href="/bot">About our scanner bot</Link>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-6xl px-5 py-6 text-xs leading-relaxed text-white/50">
          NudgeAudit is a self-audit aid. It is not legal advice, not a government certification and not affiliated with the Central Consumer
          Protection Authority. You remain responsible for your self-audit and certificate.
        </p>
      </div>
    </footer>
  );
}
