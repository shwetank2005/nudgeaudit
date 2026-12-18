"use client";

import { Check, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Animated product demo for the hero: a sample storefront being scanned, with findings
 * outlined on the page as they're detected. Sample data only. Shows the final state when
 * the visitor prefers reduced motion.
 */
const FINDINGS = [
  { id: "timer", label: "Countdown restarts for each visitor", pattern: "False urgency", sev: "fix" as const },
  { id: "addon", label: "Paid add-on pre-ticked", pattern: "Basket sneaking", sev: "fix" as const },
  { id: "stock", label: "“Only 3 left” — confirm stock", pattern: "False urgency", sev: "review" as const },
  { id: "price", label: "Struck price vs 30-day low", pattern: "Prior price", sev: "review" as const },
];
const STEPS = FINDINGS.length + 2; // scanning…, 4 findings, score
const TICK_MS = 1400;

export function ScanDemo() {
  const [step, setStep] = useState(0);
  const [seconds, setSeconds] = useState(14 * 60 + 59);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const r = setTimeout(() => setStep(STEPS), 0);
      return () => clearTimeout(r);
    }
    const t = setInterval(() => setStep((s) => (s >= STEPS + 2 ? 0 : s + 1)), TICK_MS);
    const c = setInterval(() => setSeconds((s) => (s <= 14 * 60 + 40 ? 14 * 60 + 59 : s - 1)), 1000);
    return () => {
      clearInterval(t);
      clearInterval(c);
    };
  }, []);

  const shown = Math.max(0, Math.min(step - 1, FINDINGS.length));
  const done = step > FINDINGS.length;
  const on = (id: string) => FINDINGS.findIndex((f) => f.id === id) < shown;
  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  return (
    <div className="relative" aria-label="Example: a sample store being scanned" role="img">
      {/* Glow */}
      <div className="pointer-events-none absolute -inset-x-10 -inset-y-8 -z-10 rounded-[40px] bg-[radial-gradient(60%_60%_at_50%_40%,rgb(46_196_166/0.28),transparent_70%)] blur-2xl" />
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-ink-900/80 shadow-[0_40px_80px_-20px_rgb(0_0_0/0.6)] ring-1 ring-white/5 backdrop-blur">
        {/* Window chrome */}
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <div className="flex gap-1.5">
            <span className="size-2.5 rounded-full bg-white/15" />
            <span className="size-2.5 rounded-full bg-white/15" />
            <span className="size-2.5 rounded-full bg-white/15" />
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md bg-white/[0.06] px-3 py-1 font-mono text-[11px] text-white/55">
            <span className="size-1.5 shrink-0 rounded-full bg-accent-bright" />
            <span className="truncate">examplestore.in/products/cotton-kurta</span>
          </div>
          <span className="shrink-0 rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-warning">Sample</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1.25fr_1fr]">
          {/* Storefront */}
          <div className="relative overflow-hidden border-b border-white/10 bg-white p-5 text-ink sm:border-b-0 sm:border-r">
            {!done && <div className="pointer-events-none absolute inset-x-0 top-0 h-16 animate-scan-line bg-gradient-to-b from-transparent via-accent-bright/25 to-transparent [--scan-distance:340px]" />}
            <div className="flex gap-4">
              <Image src="/sample/kurta.svg" alt="Indigo cotton kurta" width={160} height={200} unoptimized className="aspect-[4/5] w-20 shrink-0 rounded-lg object-cover" />
              <div className="min-w-0 flex-1 space-y-2.5">
                <p className="text-sm font-semibold leading-snug">Cotton kurta, indigo</p>
                <Mark on={on("price")} tone="review" className="w-fit">
                  <p className="whitespace-nowrap text-sm">
                    <span className="mr-1.5 text-muted-foreground line-through">₹1,999</span>
                    <span className="font-semibold">₹1,299</span>
                  </p>
                </Mark>
                <Mark on={on("stock")} tone="review" className="w-fit">
                  <p className="inline-block rounded bg-[#fff1e6] whitespace-nowrap px-1.5 py-0.5 text-[11px] font-medium text-[#c2410c]">Only 3 left in stock</p>
                </Mark>
              </div>
            </div>
            <Mark on={on("timer")} tone="fix" className="mt-4">
              <div className="rounded-md bg-ink-950 px-3 py-2 text-center text-xs font-semibold text-white">
                Sale ends in <span className="font-mono tabular-nums">00:{mm}:{ss}</span>
              </div>
            </Mark>
            <Mark on={on("addon")} tone="fix" className="mt-3">
              <label className="flex items-center gap-2 text-xs">
                <span className="grid size-3.5 place-items-center rounded-[3px] bg-ink text-white">
                  <Check className="size-2.5" strokeWidth={4} />
                </span>
                Add order protection (₹49)
              </label>
            </Mark>
            <div className="mt-4 rounded-md bg-ink py-2 text-center text-xs font-semibold text-white">Add to cart</div>
          </div>

          {/* Findings panel */}
          <div className="flex flex-col p-5 text-white">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/45">{done ? "Scan complete" : "Scanning"}</p>
              {!done && <Loader2 className="size-3.5 animate-spin text-accent-bright" />}
            </div>
            <ul className="mt-4 flex-1 space-y-2">
              {FINDINGS.map((f, i) => (
                <li
                  key={f.id}
                  className={cn(
                    "rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 transition-all duration-500",
                    i < shown ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className={cn("size-1.5 shrink-0 rounded-full", f.sev === "fix" ? "bg-danger-bright" : "bg-warning-bright")} />
                    <p className="truncate text-xs font-medium">{f.label}</p>
                  </div>
                  <p className="mt-0.5 pl-3.5 font-mono text-[10px] text-white/45">{f.pattern}</p>
                </li>
              ))}
            </ul>
            <div className={cn("mt-4 flex items-end justify-between border-t border-white/10 pt-4 transition-opacity duration-500", done ? "opacity-100" : "opacity-30")}>
              <div>
                <p className="text-4xl font-semibold leading-none tracking-tight tabular-nums">{done ? 62 : "--"}</p>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-white/45">Score / 100</p>
              </div>
              <span className="rounded-full bg-warning-soft px-2.5 py-1 text-[11px] font-semibold text-warning">Needs attention</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Mark({ on, tone, className, children }: { on: boolean; tone: "fix" | "review"; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("relative", className)}>
      {children}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute -inset-1.5 rounded-md border-2 transition-all duration-500",
          tone === "fix" ? "border-danger shadow-[0_0_0_4px_rgb(180_35_24/0.12)]" : "border-warning-bright shadow-[0_0_0_4px_rgb(242_163_58/0.15)]",
          on ? "scale-100 opacity-100" : "scale-[1.04] opacity-0",
        )}
      />
    </div>
  );
}
