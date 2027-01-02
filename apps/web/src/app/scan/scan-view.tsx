"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, Loader2, Lock } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScanForm } from "@/components/scan-form";
import { StatusPill } from "@/components/status-pill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { ApiFinding, ApiScan } from "@/lib/api-types";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";

const POLL_MS = 3000;

const STEPS = [
  { after: 0, label: "Checking robots.txt and opening your home page" },
  { after: 12, label: "Watching for pop-ups, timers and counters" },
  { after: 30, label: "Finding a product page" },
  { after: 45, label: "Checking prices, add-ons and pre-ticked boxes" },
  { after: 65, label: "Saving marked-up screenshots" },
];

export function ScanView() {
  const params = useSearchParams();
  const router = useRouter();
  const urlParam = params.get("url");
  const idParam = params.get("id");
  const [scan, setScan] = useState<ApiScan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const started = useRef(false);

  // Start a scan from ?url=, then switch the address bar to ?id= so a reload doesn't start another.
  useEffect(() => {
    if (started.current || idParam || !urlParam) return;
    started.current = true;
    (async () => {
      const res = await fetch("/api/scans", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: urlParam }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(res.status === 429 ? "You've run several scans in the last hour. Please try again a little later." : (data.error ?? "We couldn't start the scan."));
        return;
      }
      setScan(data as ApiScan);
      router.replace(`/scan?id=${(data as ApiScan).id}`, { scroll: false });
    })().catch(() => setError("We couldn't reach the scanner. Please try again in a minute."));
  }, [urlParam, idParam, router]);

  // Poll until done.
  const id = idParam ?? scan?.id;
  const status = scan?.status;
  useEffect(() => {
    if (!id || status === "done" || status === "failed") return;
    const t = setInterval(async () => {
      const res = await fetch(`/api/scans/${id}`, { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      setScan((await res.json()) as ApiScan);
    }, POLL_MS);
    // First load by ?id= has no scan yet.
    if (!scan) fetch(`/api/scans/${id}`, { cache: "no-store" }).then(async (r) => r.ok ? setScan(await r.json()) : setError("We couldn't find that scan.")).catch(() => undefined);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, status]);

  useEffect(() => {
    if (status === "done" || status === "failed") return;
    const t = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(t);
  }, [status]);

  if (!urlParam && !idParam) {
    return (
      <div className="mx-auto max-w-xl text-center">
        <h1 className="text-3xl font-semibold tracking-[-0.025em]">Scan your store</h1>
        <p className="mt-3 text-ink-2">Enter your store&apos;s address. It takes about two minutes.</p>
        <ScanForm className="mt-8" />
      </div>
    );
  }

  if (error) return <ErrorState message={error} />;
  if (!scan || scan.status === "queued" || scan.status === "running") return <Progress scan={scan} elapsed={elapsed} fallbackHost={urlParam} />;
  if (scan.status === "failed" || !scan.result) return <ErrorState message={scan.error ?? "The scan didn't finish."} host={scan.host} />;
  return <Result scan={scan} onUnlocked={setScan} />;
}

function Progress({ scan, elapsed, fallbackHost }: { scan: ApiScan | null; elapsed: number; fallbackHost: string | null }) {
  const current = STEPS.filter((s) => elapsed >= s.after).length - 1;
  return (
    <Card className="mx-auto max-w-xl p-8">
      <p className="text-sm text-muted-foreground">Scanning</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-[-0.025em]">{scan?.host ?? fallbackHost}</h1>
      {scan?.status === "queued" && (scan.position ?? 0) > 1 && <p className="mt-2 text-sm text-ink-2">You&apos;re number {scan.position} in the queue.</p>}
      <ol className="mt-8 space-y-4" aria-live="polite">
        {STEPS.map((s, i) => (
          <li key={s.label} className={cn("flex items-center gap-3 text-sm", i > current && "text-muted-foreground")}>
            {i < current ? (
              <CheckCircle2 className="size-5 text-accent" />
            ) : i === current ? (
              <Loader2 className="size-5 animate-spin text-accent" />
            ) : (
              <span className="size-5 rounded-full border-2 border-border" />
            )}
            {s.label}
          </li>
        ))}
      </ol>
      <p className="mt-8 text-sm text-ink-2">{elapsed}s elapsed. Our bot only reads public pages and never places an order.</p>
    </Card>
  );
}

function ErrorState({ message, host }: { message: string; host?: string }) {
  return (
    <Card className="mx-auto max-w-xl p-8">
      <div className="flex items-center gap-3 text-warning">
        <AlertTriangle className="size-5" />
        <p className="font-semibold">We couldn&apos;t scan {host ?? "that store"}</p>
      </div>
      <p className="mt-3 text-ink-2">{message}</p>
      <p className="mt-3 text-sm text-muted-foreground">
        Some sites block automated visitors. Email{" "}
        <a className="text-accent underline" href={`mailto:${site.contactEmail}`}>
          {site.contactEmail}
        </a>{" "}
        and we&apos;ll run it by hand.
      </p>
      <ScanForm className="mt-6" />
    </Card>
  );
}

const BAND = {
  low_risk: { label: "Low risk", cls: "bg-accent-soft text-accent" },
  needs_attention: { label: "Needs attention", cls: "bg-warning-soft text-warning" },
  high_risk: { label: "Fix before 1 Jan", cls: "bg-danger-soft text-danger" },
} as const;

function Result({ scan, onUnlocked }: { scan: ApiScan; onUnlocked: (s: ApiScan) => void }) {
  const r = scan.result!;
  const band = r.partial ? { label: "Partial scan", cls: "bg-white/15 text-white" } : BAND[r.band];
  const hidden = r.totalFindings - r.findings.length;
  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-3xl bg-ink-950 p-8 text-white md:p-10">
        <div className="bg-grid mask-radial pointer-events-none absolute inset-0" />
        <div className="pointer-events-none absolute -right-32 -top-32 h-[360px] w-[360px] rounded-full bg-[radial-gradient(closest-side,rgb(46_196_166/0.2),transparent)] blur-2xl" />
        <div className="relative">
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-accent-bright">Free dark-pattern scan</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.025em]">{r.host}</h1>
        <p className="mt-1 text-sm text-white/55">
          Scanned {new Date(r.finishedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · home and product page, desktop
        </p>
        <div className="mt-8 flex flex-wrap items-end gap-10">
          <div>
            <p className="text-7xl font-semibold leading-none tracking-[-0.04em] tabular-nums">{r.score}</p>
            <p className="mt-1 text-sm text-white/55">out of 100</p>
            <span className={cn("mt-3 inline-block rounded-full px-3 py-1 text-xs font-bold", band.cls)}>{band.label}</span>
          </div>
          <div className="grid grid-cols-3 gap-6">
            <Stat n={r.counts.fix} label="Fix now" border="border-danger" />
            <Stat n={r.counts.review} label="Review" border="border-[#F2A33A]" />
            <Stat n={r.counts.pass} label="Passed" border="border-accent-bright" />
          </div>
        </div>
        {r.partial && (
          <div className="mt-8 rounded-xl border border-white/15 bg-white/5 p-4 text-sm leading-relaxed text-white/85">
            <p className="font-semibold text-white">This score covers less than a normal scan.</p>
            <ul className="mt-1 list-disc pl-5">
              {r.partial.reasons.map((x) => (
                <li key={x}>{x.charAt(0).toUpperCase() + x.slice(1)}.</li>
              ))}
            </ul>
            <p className="mt-1">Checks on those pages are marked “not checked”, not passed. Don&apos;t read a high score here as a clean result.</p>
          </div>
        )}
        </div>
      </section>

      <section>
        <h2 className="text-xl font-semibold tracking-[-0.025em]">{r.findings.length ? (scan.unlocked ? "All findings" : "Top findings") : "No findings on the pages we checked"}</h2>
        <div className="mt-4 grid gap-5">
          {r.findings.map((f, i) => (
            <FindingCard key={f.id} f={f} n={i + 1} />
          ))}
        </div>
        {!scan.unlocked && hidden > 0 && <UnlockForm scan={scan} hidden={hidden} onUnlocked={onUnlocked} />}
      </section>

      <section>
        <h2 className="text-xl font-semibold tracking-[-0.025em]">All checks</h2>
        <Card className="mt-4 divide-y divide-border">
          {r.checks.map((c) => (
            <div key={c.check} className="flex items-start justify-between gap-4 px-5 py-4">
              <div>
                <p className="font-medium">
                  {c.name}
                  {c.kind === "duty" && <span className="ml-2 whitespace-nowrap text-xs font-normal text-muted-foreground">2026 amendment</span>}
                </p>
                <p className="mt-0.5 text-sm text-muted-foreground">{c.note ?? c.description}</p>
              </div>
              <StatusPill status={c.status} />
            </div>
          ))}
        </Card>
      </section>

      <section className="rounded-3xl border border-border bg-white p-8">
        <h2 className="text-xl font-semibold tracking-[-0.025em]">This free scan looked at two pages</h2>
        <p className="mt-2 max-w-2xl text-ink-2">
          The paid self-audit walks your collection, product and cart pages on desktop and mobile, up to the cart, and gives you an
          evidence PDF, a certificate PDF and a re-scan after your fixes. Every finding is checked again against its saved screenshot before it reaches you.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild variant="accent">
            <Link href="/#pricing">See plans from ₹4,999 a year</Link>
          </Button>
          <Button asChild variant="outline">
            <a href="/sample-report.pdf">View a sample report</a>
          </Button>
        </div>
      </section>
      <p className="text-sm leading-relaxed text-ink-2">
        Automated findings can be wrong. Items marked &quot;Review&quot; need a person to confirm them. This scan is a self-audit aid, not legal
        advice or a certification.
      </p>
    </div>
  );
}

function Stat({ n, label, border }: { n: number; label: string; border: string }) {
  return (
    <div className={cn("border-l-2 pl-3", border)}>
      <p className="text-3xl font-bold">{n}</p>
      <p className="text-xs text-white/60">{label}</p>
    </div>
  );
}

const PAGE_NAME = { home: "Home page", collection: "Collection page", product: "Product page", cart: "Cart" } as const;

function FindingCard({ f, n }: { f: ApiFinding; n: number }) {
  return (
    <Card className="grid overflow-hidden md:grid-cols-[1.1fr_1fr]">
      <div className="border-b border-border bg-muted md:border-b-0 md:border-r">
        <div className="flex items-center gap-1.5 border-b border-border px-3 py-2 text-xs text-muted-foreground">
          <span className="size-2 rounded-full bg-border" />
          <span className="size-2 rounded-full bg-border" />
          <span className="size-2 rounded-full bg-border" />
          <span className="ml-2 truncate">
            {PAGE_NAME[f.page]} · {f.viewport}
          </span>
        </div>
        {f.screenshot ? (
          // eslint-disable-next-line @next/next/no-img-element -- proxied, per-scan image
          <img src={f.screenshot} alt={`Screenshot for finding ${n}: ${f.title}`} className="w-full" loading="lazy" />
        ) : (
          <div className="grid h-48 place-items-center text-sm text-muted-foreground">No screenshot</div>
        )}
      </div>
      <div className="p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-accent">Finding {n}</span>
          <Badge variant={f.severity}>{f.severity === "fix" ? "Fix now" : "Review"}</Badge>
          <Badge variant="outline">{f.checkName}</Badge>
        </div>
        <h3 className="mt-3 text-lg font-semibold leading-snug">{f.title}</h3>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">What we saw</p>
        <p className="mt-1 text-sm text-ink-2">&ldquo;{f.evidence}&rdquo;</p>
        <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">How to fix it</p>
        <p className="mt-1 text-sm text-ink-2">{f.fix}</p>
      </div>
    </Card>
  );
}

function UnlockForm({ scan, hidden, onUnlocked }: { scan: ApiScan; hidden: number; onUnlocked: (s: ApiScan) => void }) {
  const [email, setEmail] = useState("");
  // Unticked by default: we don't use the patterns we flag.
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setBusy(true);
      setErr(null);
      const res = await fetch(`/api/scans/${scan.id}/unlock`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, marketingConsent: consent }),
      }).catch(() => null);
      setBusy(false);
      if (!res?.ok) {
        const d = await res?.json().catch(() => null);
        setErr(d?.error ?? "Something went wrong. Please try again.");
        return;
      }
      onUnlocked((await res.json()) as ApiScan);
    },
    [email, consent, scan.id, onUnlocked],
  );
  return (
    <Card className="mt-5 p-6">
      <div className="flex items-center gap-2 font-semibold">
        <Lock className="size-4 text-accent" />
        {hidden} more {hidden === 1 ? "finding" : "findings"} on your store
      </div>
      <p className="mt-1 text-sm text-ink-2">Enter your work email to see the full list here.</p>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <label htmlFor="email" className="sr-only">
            Work email
          </label>
          <Input id="email" type="email" required autoComplete="email" placeholder="you@yourstore.in" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            Show all findings
          </Button>
        </div>
        <label className="flex items-start gap-2 text-sm text-ink-2">
          <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          Also send me occasional updates on the dark-pattern rules. You can unsubscribe at any time.
        </label>
        {err && <p className="text-sm text-danger">{err}</p>}
      </form>
    </Card>
  );
}
