import type { Metadata } from "next";
import Link from "next/link";
import { PlanCards } from "@/components/plan-cards";
import { PLANS, site } from "@/lib/site";

export const metadata: Metadata = { title: "Pricing" };

const GST = 0.18;
const inr = (n: number) => "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function Pricing() {
  const paid = PLANS.filter((p) => p.amount > 0);
  return (
    <div className="mx-auto max-w-6xl px-5 pb-20 pt-36">
      <h1 className="text-balance text-4xl font-semibold tracking-[-0.03em] text-ink">Pricing</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-2">
        All prices are in Indian rupees. Paid plans are one-time payments for one year of service, sold by Intellipath. Nothing renews automatically.
      </p>
      <PlanCards className="mt-14" />
      <div className="mx-auto mt-16 max-w-3xl space-y-5 leading-relaxed text-ink-2 [&_a]:text-accent [&_a]:underline">
        <h2 className="text-lg font-semibold text-ink">What you pay</h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[15px]">
            <thead>
              <tr className="border-b border-border text-left text-ink">
                <th className="py-2 pr-4 font-semibold">Plan</th>
                <th className="py-2 pr-4 font-semibold">Price</th>
                <th className="py-2 pr-4 font-semibold">GST (18%)</th>
                <th className="py-2 font-semibold">Total</th>
              </tr>
            </thead>
            <tbody>
              {paid.map((p) => (
                <tr key={p.name} className="border-b border-border">
                  <td className="py-3 pr-4">{p.name}, one year</td>
                  <td className="py-3 pr-4">{inr(p.amount)}</td>
                  <td className="py-3 pr-4">{inr(p.amount * GST)}</td>
                  <td className="py-3 font-semibold text-ink">{inr(p.amount * (1 + GST))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>Every payment gets a GST tax invoice from Intellipath, so a GST-registered business can claim input tax credit.</p>
        <p>
          How and when we deliver is set out in our <Link href="/delivery">delivery policy</Link>. Refunds and cancellation are covered by our{" "}
          <Link href="/refund">refund and cancellation policy</Link>, and the service by our <Link href="/terms">terms of service</Link>. Questions:{" "}
          <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>.
        </p>
      </div>
    </div>
  );
}
