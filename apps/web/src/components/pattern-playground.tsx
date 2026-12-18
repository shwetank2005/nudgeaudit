"use client";

import { Check, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

type Example = {
  id: string;
  name: string;
  rule: string;
  seen: string;
  fix: string;
  bad: React.ReactNode;
  good: React.ReactNode;
};

const EXAMPLES: Example[] = [
  {
    id: "urgency",
    name: "False urgency",
    rule: "CCPA Dark Patterns Guidelines 2023, Annexure 1, item 1",
    seen: "The bot opens the page twice as two new visitors. The “sale ends” clock starts at 15:00 both times, so the deadline is not real.",
    fix: "Show a countdown only when it ends at a real, fixed time, and drop stock claims you can't back with live inventory.",
    bad: (
      <>
        <Price />
        <div className="mt-3 rounded-md bg-ink-950 px-3 py-2 text-center text-xs font-semibold text-white ring-2 ring-danger ring-offset-2">
          Sale ends in <span className="font-mono">00:14:59</span>
        </div>
        <p className="mt-2 w-fit rounded bg-[#fff1e6] px-1.5 py-0.5 text-[11px] font-medium text-[#c2410c] ring-2 ring-warning-bright ring-offset-1">Only 3 left!</p>
      </>
    ),
    good: (
      <>
        <Price />
        <div className="mt-3 rounded-md bg-muted px-3 py-2 text-center text-xs font-medium text-ink-2">Winter sale ends 31 Dec, 11:59 pm</div>
        <p className="mt-2 text-[11px] text-muted-foreground">In stock</p>
      </>
    ),
  },
  {
    id: "sneaking",
    name: "Basket sneaking",
    rule: "CCPA Dark Patterns Guidelines 2023, Annexure 1, item 2",
    seen: "A paid “order protection” add-on is ticked before the shopper touches it, and it lands in the cart total.",
    fix: "Leave every paid add-on unticked. The cart should hold only what the buyer chose.",
    bad: (
      <>
        <Price />
        <label className="mt-3 flex items-center gap-2 rounded-md px-1 py-1 text-xs ring-2 ring-danger ring-offset-2">
          <span className="grid size-3.5 place-items-center rounded-[3px] bg-ink text-white">
            <Check className="size-2.5" strokeWidth={4} />
          </span>
          Add order protection (₹49)
        </label>
        <CartTotal total="₹1,348" />
      </>
    ),
    good: (
      <>
        <Price />
        <label className="mt-3 flex items-center gap-2 px-1 py-1 text-xs">
          <span className="size-3.5 rounded-[3px] border border-border-strong bg-white" />
          Add order protection (₹49)
        </label>
        <CartTotal total="₹1,299" />
      </>
    ),
  },
  {
    id: "drip",
    name: "Drip pricing",
    rule: "CCPA Dark Patterns Guidelines 2023, Annexure 1, item 8",
    seen: "The product page says ₹1,299. A “convenience fee” appears for the first time in the cart.",
    fix: "Show every unavoidable fee on the product page, or fold it into the price.",
    bad: (
      <>
        <Price />
        <div className="mt-3 space-y-1 rounded-md border border-border p-2 text-[11px]">
          <Row k="Kurta" v="₹1,299" />
          <div className="rounded px-1 ring-2 ring-danger ring-offset-1">
            <Row k="Convenience fee" v="₹49" />
          </div>
          <Row k="Total" v="₹1,348" bold />
        </div>
      </>
    ),
    good: (
      <>
        <Price note="incl. all fees" />
        <div className="mt-3 space-y-1 rounded-md border border-border p-2 text-[11px]">
          <Row k="Kurta" v="₹1,299" />
          <Row k="Total" v="₹1,299" bold />
        </div>
      </>
    ),
  },
  {
    id: "shame",
    name: "Confirm shaming",
    rule: "CCPA Dark Patterns Guidelines 2023, Annexure 1, item 3",
    seen: "The pop-up's decline link reads “No thanks, I like paying full price”, which guilt-trips the shopper into saying yes.",
    fix: "Use a neutral way out, such as “No thanks” or a clear close button.",
    bad: (
      <Popup>
        <p className="mt-2 text-center text-[11px] text-muted-foreground underline ring-2 ring-danger ring-offset-2">No thanks, I like paying full price</p>
      </Popup>
    ),
    good: (
      <Popup>
        <p className="mt-2 text-center text-[11px] text-ink-2 underline">No thanks</p>
      </Popup>
    ),
  },
];

function Price({ note }: { note?: string }) {
  return (
    <div className="flex gap-3">
      <Image src="/sample/kurta.svg" alt="Indigo cotton kurta" width={160} height={200} unoptimized className="aspect-[4/5] w-14 shrink-0 rounded-md object-cover" />
      <div>
        <p className="text-sm font-semibold">Cotton kurta, indigo</p>
        <p className="mt-1 text-sm font-semibold">
          ₹1,299 {note && <span className="text-[11px] font-normal text-muted-foreground">{note}</span>}
        </p>
      </div>
    </div>
  );
}
function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={cn("flex justify-between", bold && "border-t border-border pt-1 font-semibold")}>
      <span>{k}</span>
      <span className="tabular-nums">{v}</span>
    </div>
  );
}
function CartTotal({ total }: { total: string }) {
  return (
    <p className="mt-3 flex justify-between border-t border-border pt-2 text-xs font-semibold">
      <span>Cart total</span>
      <span className="tabular-nums">{total}</span>
    </p>
  );
}
function Popup({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-[240px] rounded-lg border border-border bg-white p-4 shadow-lg">
      <p className="text-center text-sm font-semibold">Get 15% off your first order</p>
      <div className="mt-3 h-7 rounded border border-border bg-muted" />
      <div className="mt-2 rounded bg-ink py-1.5 text-center text-[11px] font-semibold text-white">Unlock offer</div>
      {children}
    </div>
  );
}

/** Pick a pattern, then flip between what the bot flags and the compliant version. */
export function PatternPlayground() {
  const [active, setActive] = useState(EXAMPLES[0]!.id);
  const [fixed, setFixed] = useState(false);
  const ex = EXAMPLES.find((e) => e.id === active) ?? EXAMPLES[0]!;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0" role="tablist" aria-label="Dark pattern examples">
        {EXAMPLES.map((e, i) => {
          const on = e.id === active;
          return (
            <button
              key={e.id}
              role="tab"
              aria-selected={on}
              onClick={() => {
                setActive(e.id);
                setFixed(false);
              }}
              className={cn(
                "group shrink-0 rounded-full border px-4 py-2 text-left transition-all duration-300 lg:rounded-2xl lg:p-5",
                on ? "border-accent/40 bg-white shadow-[0_16px_40px_-20px_rgb(14_143_126/0.45)]" : "border-transparent hover:border-border hover:bg-white/70",
              )}
            >
              <div className="flex items-center gap-2 lg:gap-3">
                <span className={cn("hidden font-mono text-xs lg:inline", on ? "text-accent" : "text-muted-foreground")}>{String(i + 1).padStart(2, "0")}</span>
                <span className={cn("whitespace-nowrap text-sm font-semibold tracking-tight lg:text-base", on ? "text-ink" : "text-ink-2")}>{e.name}</span>
              </div>
              <div className={cn("hidden transition-all duration-300 lg:grid", on ? "mt-2 grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
                <p className="overflow-hidden pl-7 text-sm leading-relaxed text-ink-2/80">{e.seen}</p>
              </div>
            </button>
          );
        })}
      </div>

      <div className="relative overflow-hidden rounded-3xl border border-border bg-white shadow-[0_30px_80px_-40px_rgb(11_31_51/0.35)]">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
          <div className="flex min-w-0 items-center gap-2 font-mono text-[11px] text-muted-foreground">
            <span className="flex gap-1">
              <span className="size-2 rounded-full bg-border-strong" />
              <span className="size-2 rounded-full bg-border-strong" />
              <span className="size-2 rounded-full bg-border-strong" />
            </span>
            <span className="truncate">examplestore.in · sample</span>
          </div>
          <div className="flex shrink-0 rounded-full bg-muted p-1 text-xs font-semibold" role="group" aria-label="Show version">
            <button onClick={() => setFixed(false)} aria-pressed={!fixed} className={cn("rounded-full px-3 py-1.5 transition-colors", !fixed ? "bg-danger text-white" : "text-muted-foreground hover:text-ink")}>
              Flagged
            </button>
            <button onClick={() => setFixed(true)} aria-pressed={fixed} className={cn("rounded-full px-3 py-1.5 transition-colors", fixed ? "bg-accent text-white" : "text-muted-foreground hover:text-ink")}>
              Fixed
            </button>
          </div>
        </div>

        <div className="relative grid min-h-[260px] place-items-center bg-[radial-gradient(circle_at_1px_1px,rgb(11_31_51/0.07)_1px,transparent_0)] bg-[size:16px_16px] p-8">
          <div key={ex.id + fixed} className="w-full max-w-[300px] animate-fade-up rounded-xl border border-border bg-white p-4 text-ink shadow-sm">
            {fixed ? ex.good : ex.bad}
          </div>
        </div>

        <div className={cn("border-t px-6 py-5 transition-colors duration-300", fixed ? "border-accent/20 bg-accent-soft/60" : "border-danger/15 bg-danger-soft/60")}>
          <p className={cn("flex items-center gap-2 text-sm font-semibold", fixed ? "text-accent" : "text-danger")}>
            {fixed ? <ShieldCheck className="size-4" /> : <ShieldAlert className="size-4" />}
            {fixed ? "How to fix it" : "Finding: fix before 1 January"}
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{fixed ? ex.fix : ex.seen}</p>
          <p className="mt-3 flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
            {fixed ? <Check className="size-3" /> : <X className="size-3" />}
            {ex.rule}
          </p>
        </div>
      </div>
    </div>
  );
}
