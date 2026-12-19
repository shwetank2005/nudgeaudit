import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PLANS, site } from "@/lib/site";
import { cn } from "@/lib/utils";

/** The three plan cards and the GST and payment note. Used on the home page and on /pricing. */
export function PlanCards({ className }: { className?: string }) {
  return (
    <div className={className}>
      <div className="grid items-stretch gap-5 md:grid-cols-3">
        {PLANS.map((p) => (
          <div
            key={p.name}
            className={cn(
              "relative flex flex-col rounded-2xl p-7",
              p.highlight ? "border-gradient shadow-[0_24px_60px_-24px_rgb(14_143_126/0.45)] md:-my-3 md:py-10" : "border border-border bg-white",
            )}
          >
            {p.highlight && (
              <span className="absolute -top-3 left-7 rounded-full bg-ink px-3 py-1 text-xs font-medium text-white">Most stores</span>
            )}
            <p className="font-semibold text-ink">{p.name}</p>
            <p className="mt-1 text-sm text-muted-foreground">{p.audience}</p>
            <p className="mt-6 flex items-baseline gap-2">
              <span className="text-[2.75rem] font-semibold leading-none tracking-[-0.03em] text-ink">{p.price}</span>
              {p.period && <span className="text-sm text-muted-foreground">{p.period}</span>}
            </p>
            <Button asChild className="mt-7 w-full" size="lg" variant={p.highlight ? "accent" : "outline"}>
              {site.onlinePayment && "buyPlan" in p ? (
                <a href={`/buy?plan=${p.buyPlan}`}>Buy now</a>
              ) : (
                <a href={p.cta.href === "mailto:" ? `mailto:${site.contactEmail}?subject=${encodeURIComponent(p.cta.subject)}` : p.cta.href}>{p.cta.label}</a>
              )}
            </Button>
            <ul className="mt-7 flex-1 space-y-3 border-t border-border pt-7 text-sm text-ink-2">
              {p.features.map((f) => (
                <li key={f} className="flex gap-2.5">
                  <Check className="mt-0.5 size-4 shrink-0 text-accent" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-8 text-center text-[15px] text-ink">
        Prices exclude 18% GST. Paid audits open on 22 December 2026.{" "}
        {site.onlinePayment
          ? "Pay online by UPI, card or net banking through Razorpay, or book by email and pay by bank transfer."
          : "Book by email and pay by bank transfer or UPI; online payment is coming soon."}{" "}
        Reports are delivered within 48 hours.
      </p>
    </div>
  );
}
