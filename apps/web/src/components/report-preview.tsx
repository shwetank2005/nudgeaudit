"use client";

import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";

const PAGES = [
  { id: "cover", tab: "Cover", src: "/sample/cover.jpg", title: "Your score and what's open", body: "Score out of 100, with findings to fix, findings to review, checks passed and checks not yet covered. The same counts appear on every page." },
  { id: "summary", tab: "All 17 checks", src: "/sample/summary.jpg", title: "Every pattern, every duty", body: "One row for each of the 13 dark patterns and the 4 duties added in 2026, with what we found and its status. Nothing is left out or quietly marked as passed." },
  { id: "finding", tab: "A finding", src: "/sample/finding.jpg", title: "Evidence you can show anyone", body: "A dated screenshot with the problem outlined, what we saw, the exact rule it touches, and a plain-language fix." },
  { id: "review", tab: "A review item", src: "/sample/review.jpg", title: "Claims you need to prove", body: "Things a bot can't judge alone, such as a countdown or a stock claim. You confirm them with your own records, or fix them." },
  { id: "certificate", tab: "Statement", src: "/sample/certificate.jpg", title: "Your self-audit statement", body: "Date, scope, method and limits, signed by you. It stays marked DRAFT until every finding is fixed and every check is covered." },
] as const;

/** Tabbed preview of the sample report, with real pages rendered from the sample PDF. */
export function ReportPreview() {
  const [i, setI] = useState(0);
  const page = PAGES[i]!;
  return (
    <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Sample report pages">
          {PAGES.map((p, n) => (
            <button
              key={p.id}
              role="tab"
              aria-selected={n === i}
              onClick={() => setI(n)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-all",
                n === i ? "border-ink bg-ink text-white shadow-sm" : "border-border-strong bg-white text-ink-2 hover:border-ink/30",
              )}
            >
              {p.tab}
            </button>
          ))}
        </div>
        <div key={page.id} className="mt-8 animate-fade-up">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-accent">
            Page {String(i + 1).padStart(2, "0")} / {String(PAGES.length).padStart(2, "0")}
          </p>
          <h3 className="mt-3 text-2xl font-semibold tracking-tight text-ink">{page.title}</h3>
          <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink-2/80">{page.body}</p>
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3 text-sm">
          <a href="/sample-report.pdf" className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-4 py-2.5 font-medium text-white transition-colors hover:bg-ink-2">
            Open the full sample report <ArrowUpRight className="size-4" />
          </a>
          <a href="/sample-certificate.pdf" className="inline-flex items-center gap-1 font-medium text-accent underline-offset-4 hover:underline">
            Sample statement <ArrowUpRight className="size-3.5" />
          </a>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Sample data from a demo store, not a real business.</p>
      </div>

      <div className="relative mx-auto h-[460px] w-full max-w-[520px] md:h-[560px]">
        {PAGES.map((p, n) => {
          const d = n - i;
          const visible = Math.abs(d) <= 2;
          return (
            <button
              key={p.id}
              onClick={() => setI(n)}
              aria-label={`Show ${p.tab}`}
              tabIndex={d === 0 ? -1 : 0}
              className={cn(
                "absolute left-1/2 top-0 w-[68%] overflow-hidden rounded-xl border border-border bg-white transition-all duration-500 ease-[cubic-bezier(.2,.7,.2,1)]",
                d === 0 ? "z-30 shadow-[0_40px_80px_-24px_rgb(11_31_51/0.45)]" : "z-10 shadow-[0_20px_40px_-20px_rgb(11_31_51/0.35)]",
                !visible && "pointer-events-none opacity-0",
              )}
              style={{
                transform: `translateX(calc(-50% + ${d * 22}%)) translateY(${Math.abs(d) * 14}px) rotate(${d * 3}deg) scale(${1 - Math.abs(d) * 0.07})`,
                zIndex: 30 - Math.abs(d),
                opacity: visible ? (d === 0 ? 1 : 0.85 - Math.abs(d) * 0.2) : 0,
              }}
            >
              <Image src={p.src} alt={`Sample report: ${p.title}`} width={1075} height={1521} className="w-full" sizes="(min-width: 768px) 360px, 70vw" priority={n === 0} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
