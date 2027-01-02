"use client";

import { CheckCircle2, Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { GST_STATES } from "@/lib/gst-states";
import { PLANS, site } from "@/lib/site";

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (ev: string, cb: (r: { error?: { description?: string } }) => void) => void };
declare global {
  interface Window {
    Razorpay?: new (o: Record<string, unknown>) => RazorpayInstance;
  }
}

const PLAN_NAMES: Record<string, string> = { self_audit: "Self-audit", pro: "Pro" };
const inr = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function loadCheckout(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((done) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => done(true);
    s.onerror = () => done(false);
    document.body.appendChild(s);
  });
}

const field = "text-sm font-medium text-ink";

export function BuyForm() {
  const plan = useSearchParams().get("plan") ?? "self_audit";
  const info = PLANS.find((p) => "buyPlan" in p && p.buyPlan === plan);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [f, setF] = useState({ email: "", name: "", address: "", stateCode: "", gstin: "" });
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ status: "paid" | "pending"; email: string } | null>(null);

  useEffect(() => {
    fetch("/api/pay/config")
      .then((r) => r.json())
      .then((c: { enabled?: boolean }) => setEnabled(!!c.enabled))
      .catch(() => setEnabled(false));
  }, []);

  if (!info) {
    return (
      <Card>
        <h1 className="text-2xl font-semibold tracking-tight">Choose a plan</h1>
        <p className="mt-2 text-ink-2/80">
          This plan can&apos;t be bought online. See <Link className="text-accent underline" href="/pricing">pricing</Link>.
        </p>
      </Card>
    );
  }
  const total = info.amount * 118; // paise: price + 18% GST

  if (done) {
    return (
      <Card className="text-center">
        <CheckCircle2 className="mx-auto size-10 text-accent" />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">{done.status === "paid" ? "Payment received" : "Payment being confirmed"}</h1>
        <p className="mt-3 text-ink-2/80">
          {done.status === "paid"
            ? `Your ${info.name} plan is active for one year. We've emailed a receipt to ${done.email}; your GST invoice follows within one working day.`
            : `Razorpay is confirming your payment. This usually takes a minute. We'll email ${done.email} as soon as it's done.`}
        </p>
        <p className="mt-3 text-ink-2/80">Next, sign in with the same email, add your store and answer the short questionnaire. Your audit starts then.</p>
        <Button asChild className="mt-6 h-11 w-full" variant="accent">
          <Link href="/login">Sign in to start your audit</Link>
        </Button>
      </Card>
    );
  }

  if (enabled === false) {
    return (
      <Card>
        <h1 className="text-2xl font-semibold tracking-tight">Online payment isn&apos;t open yet</h1>
        <p className="mt-2 text-ink-2/80">
          Book your audit by email at{" "}
          <a className="text-accent underline" href={`mailto:${site.contactEmail}?subject=${encodeURIComponent(`Book NudgeAudit ${info.name}`)}`}>
            {site.contactEmail}
          </a>{" "}
          and pay by bank transfer or UPI.
        </p>
      </Card>
    );
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const [loaded, res] = await Promise.all([
        loadCheckout(),
        fetch("/api/pay/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan, ...f, acceptTerms: accept }) }),
      ]);
      const order = (await res.json().catch(() => ({}))) as { error?: string; orderId?: string; keyId?: string; amount?: number; currency?: string; email?: string; name?: string };
      if (!res.ok || !order.orderId) throw new Error(order.error ?? "We couldn't start the payment. Please try again.");
      if (!loaded || !window.Razorpay) throw new Error("Razorpay's payment window didn't load. Check your connection or ad blocker and try again.");
      const rzp = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: order.currency,
        name: "NudgeAudit",
        description: `${info.name}, one year (incl. 18% GST)`,
        prefill: { email: order.email, name: order.name },
        notes: { plan },
        theme: { color: "#0E8F7E" },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (r: RazorpayResponse) => {
          const v = await fetch("/api/pay/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) }).catch(() => null);
          const out = (await v?.json().catch(() => null)) as { status?: "paid" | "pending"; error?: string } | null;
          if (v?.ok && out?.status) setDone({ status: out.status, email: f.email.trim().toLowerCase() });
          else {
            // The webhook still records a real payment; tell the buyer what to do if it doesn't.
            setDone({ status: "pending", email: f.email.trim().toLowerCase() });
          }
          setBusy(false);
        },
      });
      rzp.on("payment.failed", (r) => {
        setError(r.error?.description ? `Payment failed: ${r.error.description}` : "Payment failed. No money was taken; please try again.");
        setBusy(false);
      });
      rzp.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  };

  return (
    <Card>
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">Buy NudgeAudit</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">{PLAN_NAMES[plan] ?? info.name}, one year</h1>
      <dl className="mt-5 space-y-1.5 rounded-xl bg-muted/70 p-4 text-[15px]">
        <div className="flex justify-between"><dt>Price</dt><dd>{inr(info.amount * 100)}</dd></div>
        <div className="flex justify-between"><dt>GST (18%)</dt><dd>{inr(info.amount * 18)}</dd></div>
        <div className="flex justify-between border-t border-border pt-1.5 font-semibold text-ink"><dt>Total</dt><dd>{inr(total)}</dd></div>
      </dl>
      <form className="mt-6 space-y-4" onSubmit={pay}>
        <div className="space-y-1.5">
          <label htmlFor="email" className={field}>Email</label>
          <Input id="email" type="email" required autoComplete="email" placeholder="you@yourstore.in" value={f.email} onChange={set("email")} className="h-11" />
          <p className="text-xs text-muted-foreground">You&apos;ll sign in with this email to run your audit.</p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="name" className={field}>Business or full name (for the invoice)</label>
          <Input id="name" required autoComplete="organization" value={f.name} onChange={set("name")} className="h-11" />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="address" className={field}>Billing address</label>
          <textarea
            id="address"
            required
            rows={2}
            autoComplete="street-address"
            value={f.address}
            onChange={set("address")}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="state" className={field}>State</label>
            <select id="state" required value={f.stateCode} onChange={set("stateCode")} className="h-11 w-full rounded-md border border-border bg-background px-3 text-sm">
              <option value="">Choose</option>
              {GST_STATES.map(([code, name]) => (
                <option key={code} value={code}>{name}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="gstin" className={field}>GSTIN (optional)</label>
            <Input id="gstin" maxLength={15} placeholder="29ABCDE1234F1Z5" value={f.gstin} onChange={set("gstin")} className="h-11 uppercase" />
          </div>
        </div>
        <label className="flex items-start gap-2.5 text-sm text-ink-2">
          <input type="checkbox" required checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-0.5 size-4 accent-[#0E8F7E]" />
          <span>
            I agree to the <Link className="text-accent underline" href="/terms" target="_blank">terms of service</Link> and the{" "}
            <Link className="text-accent underline" href="/refund" target="_blank">refund and cancellation policy</Link>.
          </span>
        </label>
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button type="submit" variant="accent" className="h-11 w-full" disabled={busy || enabled === null}>
          {busy ? <Loader2 className="animate-spin" /> : <Lock />}
          Pay {inr(total)}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          Secure payment by Razorpay: UPI, cards, net banking and wallets. Sold by {site.operator.name}. One-time payment, never renewed automatically.
        </p>
      </form>
    </Card>
  );
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-border bg-white p-8 shadow-sm ${className}`}>{children}</div>;
}
