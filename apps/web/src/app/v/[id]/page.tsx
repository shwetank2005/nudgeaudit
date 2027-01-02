import { CheckCircle2, Clock, FileWarning, XCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { SCANNER_API_KEY, SCANNER_URL } from "@/lib/scanner";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Check a self-audit statement", robots: { index: false } };

type Verify = {
  reportId: string;
  host: string;
  businessName: string | null;
  status: "valid" | "draft" | "expired" | "withdrawn";
  auditDate: string;
  validUntil: string;
  deliveredAt: string;
  kind: string;
  scope: { pages: string; devices: string } | null;
  result: string | null;
  reviewed: boolean | null;
  withdrawnAt: string | null;
};

const STATUS = {
  valid: { label: "Current", icon: CheckCircle2, cls: "bg-accent-soft text-accent", text: "This statement was issued through NudgeAudit and is within its 12 months." },
  draft: {
    label: "Draft, not yet issuable",
    icon: FileWarning,
    cls: "bg-warning-soft text-warning",
    text: "The audit found items still to fix, or checks not yet covered. The store has not yet earned a completed statement.",
  },
  expired: { label: "Expired", icon: Clock, cls: "bg-muted text-ink-2", text: "More than 12 months have passed since this audit. The store should run a new one." },
  withdrawn: { label: "Withdrawn", icon: XCircle, cls: "bg-red-50 text-red-700", text: "This statement has been withdrawn and should no longer be shown." },
} as const;

const date = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

async function load(id: string): Promise<Verify | null | "error"> {
  if (!/^NA-\d{4}-[0-9A-F]{6}$/.test(id)) return null;
  try {
    const res = await fetch(`${SCANNER_URL}/api/verify/${id}`, { headers: { "x-api-key": SCANNER_API_KEY }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (res.status === 404) return null;
    if (!res.ok) return "error";
    return (await res.json()) as Verify;
  } catch {
    return "error";
  }
}

async function Statement({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const v = await load(id);
  if (v === "error") return <p className="mt-8 text-ink-2">We couldn&apos;t check this statement right now. Please try again in a minute.</p>;
  if (!v)
    return (
      <div className="mt-8 rounded-2xl border border-border bg-white p-8">
        <p className="text-lg font-semibold text-ink">No statement with the number {id}</p>
        <p className="mt-2 text-ink-2">
          Check the number on the statement or badge. If a store shows a NudgeAudit badge that leads here, it was not issued by us. Please tell us at{" "}
          <a className="text-accent underline" href={`mailto:${site.contactEmail}?subject=Badge%20check%20${encodeURIComponent(id)}`}>{site.contactEmail}</a>.
        </p>
      </div>
    );
  const s = STATUS[v.status];
  return (
    <div className="mt-8 overflow-hidden rounded-2xl border border-border bg-white">
      <div className="border-b border-border p-8">
        <span className={cn("inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold", s.cls)}>
          <s.icon className="size-4" /> {s.label}
        </span>
        <p className="mt-4 text-2xl font-semibold tracking-[-0.02em] text-ink">{v.host}</p>
        {v.businessName && <p className="text-ink-2">{v.businessName}</p>}
        <p className="mt-3 max-w-xl text-[15px] text-ink-2">{s.text}</p>
      </div>
      <dl className="grid gap-x-8 gap-y-4 p-8 text-[15px] sm:grid-cols-[11rem_1fr]">
        <dt className="text-ink-2">Statement</dt>
        <dd className="font-mono text-ink">{v.reportId}</dd>
        <dt className="text-ink-2">Audit date</dt>
        <dd className="text-ink">{date(v.auditDate)}</dd>
        <dt className="text-ink-2">{v.status === "expired" ? "Expired on" : "Valid until"}</dt>
        <dd className="text-ink">{date(v.validUntil)}</dd>
        {v.withdrawnAt && (
          <>
            <dt className="text-ink-2">Withdrawn on</dt>
            <dd className="text-ink">{date(v.withdrawnAt)}</dd>
          </>
        )}
        {v.scope && (
          <>
            <dt className="text-ink-2">Scope</dt>
            <dd className="text-ink">
              {v.scope.pages} pages; {v.scope.devices}. Checkout and payment not tested.
            </dd>
          </>
        )}
        <dt className="text-ink-2">Method</dt>
        <dd className="text-ink">Automated shopper walk-through with screenshot evidence for the 13 dark patterns in the CCPA Guidelines, 2023{v.reviewed ? ", reviewed by a person" : ""}.</dd>
        {v.result && (
          <>
            <dt className="text-ink-2">Result</dt>
            <dd className="text-ink">{v.result}</dd>
          </>
        )}
      </dl>
      <p className="border-t border-border bg-muted/50 px-8 py-5 text-sm leading-relaxed text-ink-2">
        This is the store&apos;s own self-audit, with evidence gathered by NudgeAudit. It is not legal advice, not a government certification and not a guarantee of
        compliance. NudgeAudit is not affiliated with the Central Consumer Protection Authority.{" "}
        <Link className="text-accent underline" href="/">About NudgeAudit</Link>
      </p>
    </div>
  );
}

/** One example number so the page shell can be prerendered; real numbers render on request. */
export function generateStaticParams() {
  return [{ id: "NA-2026-000000" }];
}

export default function VerifyPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="bg-muted/60">
      <div className="mx-auto min-h-[70vh] max-w-3xl px-5 pb-20 pt-32">
        <p className="font-mono text-[13px] uppercase tracking-[0.14em] text-[#0B7A6B]">Statement check</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-ink">Dark-pattern self-audit statement</h1>
        <Suspense fallback={<p className="mt-8 text-ink-2">Checking…</p>}>
          <Statement params={params} />
        </Suspense>
      </div>
    </div>
  );
}
