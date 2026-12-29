"use client";

import { Check, CheckCircle2, Copy, Download, KeyRound, Loader2, Lock, LogOut, Plus, ShieldCheck, Store } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";

type Questionnaire = {
  sellsSubscriptions: boolean;
  offersFreeTrials: boolean;
  hasAutoRenewal: boolean;
  runsAds: boolean;
  checkoutAddsCharges?: boolean;
  adLinks: string[];
  signedBy: string;
};
type Audit = {
  id: string;
  kind?: "audit" | "rescan" | "quarterly";
  status: "questionnaire" | "in_review" | "delivered";
  createdAt: string;
  questionnaire: Questionnaire | null;
  testLogin: { savedAt?: string; wipedAt?: string } | null;
  reportId: string | null;
  deliveredAt: string | null;
  files: string[];
};
type Coverage = { plan: string; name: string; endsAt: string; rescansLeft: number; quarterly: boolean } | null;
type StoreInfo = {
  id: string;
  host: string;
  businessName: string | null;
  verified: boolean;
  verifyMethod: string | null;
  verifyToken: string | null;
  audits: Audit[];
  coverage?: Coverage;
};
type PlanSummary = { id: string; plan: string; name: string; startsAt: string; endsAt: string; storeSlots: number; storesUsed: number; rescansPerStore: number; quarterly: boolean };
type Me = { email: string; owner?: boolean; testLoginsEnabled: boolean; stores: StoreInfo[]; plans?: PlanSummary[]; storeLimit?: number };

const date = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

async function api<T>(path: string, method = "GET", body?: unknown): Promise<{ ok: true; data: T } | { ok: false; error: string; status: number }> {
  const res = await fetch(`/api/account/${path}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  if (!res) return { ok: false, error: "We couldn't reach the server. Check your connection.", status: 0 };
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  return res.ok ? { ok: true, data: json } : { ok: false, error: json.error ?? "Something went wrong.", status: res.status };
}

export function AccountView() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const load = useCallback(async () => {
    const r = await api<Me>("me");
    if (!r.ok && r.status === 401) return router.replace("/login");
    if (r.ok) setMe(r.data);
    window.dispatchEvent(new Event("na-auth")); // header: "Your account" / "Sign in"
  }, [router]);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  if (!me) return <Loader2 className="mx-auto size-6 animate-spin text-muted-foreground" />;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-accent">Your account</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.025em]">Paid audits</h1>
          <p className="mt-1 text-sm text-muted-foreground">Signed in as {me.email}</p>
          {me.owner && (
            <Link href="/orders" className="mt-1 inline-block text-sm text-accent underline underline-offset-2">
              See all orders
            </Link>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            await api("logout", "POST", {});
            window.dispatchEvent(new Event("na-auth"));
            router.replace("/login");
          }}
        >
          <LogOut /> Sign out
        </Button>
      </div>

      <PlansPanel plans={me.plans ?? []} />

      {me.stores.map((s) => (
        <StoreCard key={s.id} store={s} testLoginsEnabled={me.testLoginsEnabled} onChange={load} />
      ))}
      <AddStore first={me.stores.length === 0} onAdded={load} />
    </div>
  );
}

function PlansPanel({ plans }: { plans: PlanSummary[] }) {
  if (plans.length === 0)
    return (
      <Panel className="bg-muted/40">
        <p className="font-semibold">No plan yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          You can add your store and confirm you own it now. The paid audit starts once your plan is active. Questions? Write to {site.contactEmail}.
        </p>
      </Panel>
    );
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {plans.map((p) => (
        <Panel key={p.id} className="p-5 md:p-6">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-accent">Your plan</p>
          <p className="mt-1 text-lg font-semibold">{p.name}</p>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{p.plan === "partner" ? "Audit credits used" : "Stores used"}</dt>
            <dd className="font-medium">
              {p.storesUsed} of {p.storeSlots}
            </dd>
            <dt className="text-muted-foreground">Re-scans per store</dt>
            <dd className="font-medium">{p.rescansPerStore}</dd>
            <dt className="text-muted-foreground">Automatic re-scan</dt>
            <dd className="font-medium">{p.quarterly ? "Every 3 months" : "Not included"}</dd>
            <dt className="text-muted-foreground">Valid until</dt>
            <dd className="font-medium">{date(p.endsAt)}</dd>
          </dl>
        </Panel>
      ))}
    </div>
  );
}

function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn("rounded-2xl border border-border bg-white p-6 md:p-8", className)}>{children}</section>;
}

function ErrorText({ error }: { error: string | null }) {
  return error ? <p className="mt-2 text-sm text-danger">{error}</p> : null;
}

function AddStore({ first, onAdded }: { first: boolean; onAdded: () => void }) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Panel className={first ? "" : "border-dashed"}>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Plus className="size-5 text-accent" /> {first ? "Add your store" : "Add another store"}
      </h2>
      <form
        className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_auto]"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const r = await api("stores", "POST", { url, businessName: name });
          setBusy(false);
          if (!r.ok) return setError(r.error);
          setUrl("");
          setName("");
          onAdded();
        }}
      >
        <Input required placeholder="yourstore.in" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Store address" className="h-11" />
        <Input placeholder="Legal business name (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Legal business name" className="h-11" />
        <Button type="submit" className="h-11" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />} Add store
        </Button>
      </form>
      <ErrorText error={error} />
    </Panel>
  );
}

function StoreCard({ store, testLoginsEnabled, onChange }: { store: StoreInfo; testLoginsEnabled: boolean; onChange: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const audit = store.audits[0];
  const cov = store.coverage;
  const canRescan = audit?.status === "delivered" && !!cov && cov.rescansLeft > 0;
  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl border border-border bg-muted text-accent">
            <Store className="size-5" />
          </span>
          <div>
            <p className="text-lg font-semibold">{store.host}</p>
            {store.businessName && <p className="text-sm text-muted-foreground">{store.businessName}</p>}
          </div>
        </div>
        {store.verified ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
            <ShieldCheck className="size-3.5" /> Ownership confirmed
          </span>
        ) : (
          <span className="rounded-full bg-warning-soft px-3 py-1 text-xs font-semibold text-warning">Ownership not confirmed</span>
        )}
      </div>

      {!store.verified && store.verifyToken && (
        <div className="mt-6 rounded-xl border border-border bg-muted/60 p-5">
          <p className="font-medium">Confirm you own {store.host}</p>
          <p className="mt-1 text-sm text-ink-2/80">
            We only audit and issue statements for stores whose owners have confirmed them. Add this tag inside the <code>&lt;head&gt;</code> of your home
            page. On Shopify: Online Store → Themes → Edit code → <code>theme.liquid</code>, just above <code>&lt;/head&gt;</code>.
          </p>
          <CopyLine text={`<meta name="nudgeaudit-verify" content="${store.verifyToken}">`} />
          <p className="mt-2 text-sm text-ink-2">Or sign in with an email address at {store.host} and we&apos;ll confirm it straight away. You can remove the tag after this step.</p>
          <Button
            className="mt-4"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              const r = await api(`stores/${store.id}/verify`, "POST", {});
              setBusy(false);
              if (!r.ok) return setError(r.error);
              onChange();
            }}
          >
            {busy && <Loader2 className="animate-spin" />} Check now
          </Button>
          <ErrorText error={error} />
        </div>
      )}

      {store.verified && !audit && (
        <div className="mt-6">
          <Button
            variant="accent"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await api(`stores/${store.id}/audits`, "POST", {});
              setBusy(false);
              if (!r.ok) return setError(r.error);
              onChange();
            }}
          >
            {busy && <Loader2 className="animate-spin" />} Start the paid audit
          </Button>
          <ErrorText error={error} />
        </div>
      )}

      {cov && (
        <p className="mt-4 text-sm text-muted-foreground">
          Covered by {cov.name} until {date(cov.endsAt)} · {cov.rescansLeft} re-scan{cov.rescansLeft === 1 ? "" : "s"} left
          {cov.quarterly ? " · automatic re-scan every 3 months" : ""}
        </p>
      )}

      {audit && <AuditSteps audit={audit} host={store.host} testLoginsEnabled={testLoginsEnabled} onChange={onChange} />}

      {canRescan && (
        <div className="mt-6">
          <Button
            variant="outline"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const r = await api(`stores/${store.id}/audits`, "POST", {});
              setBusy(false);
              if (!r.ok) return setError(r.error);
              onChange();
            }}
          >
            {busy && <Loader2 className="animate-spin" />} Re-scan after your fixes
          </Button>
          <ErrorText error={error} />
        </div>
      )}
    </Panel>
  );
}

function CopyLine({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-3 flex items-center gap-2 rounded-lg border border-border bg-white p-2 pl-3">
      <code className="min-w-0 flex-1 break-all font-mono text-[13px] leading-relaxed">{text}</code>
      <Button
        size="sm"
        variant="outline"
        onClick={async () => {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

function Step({ n, title, done, active, children }: { n: number; title: string; done: boolean; active: boolean; children?: React.ReactNode }) {
  return (
    <li className="relative pl-12">
      <span
        className={cn(
          "absolute left-0 top-0 grid size-8 place-items-center rounded-full border text-sm font-semibold",
          done ? "border-accent bg-accent text-white" : active ? "border-accent text-accent" : "border-border text-muted-foreground",
        )}
      >
        {done ? <Check className="size-4" /> : !active ? <Lock className="size-3.5" /> : n}
      </span>
      <p className="pt-1 font-semibold text-ink">{title}</p>
      {!done && !active && n > 1 && <p className="mt-0.5 text-sm text-ink-2">Unlocks after step {n - 1}</p>}
      {children && <div className="mt-3">{children}</div>}
    </li>
  );
}

function needsTestLogin(q: Questionnaire | null) {
  return !!q && (q.sellsSubscriptions || q.offersFreeTrials || q.hasAutoRenewal);
}

function AuditSteps({ audit, host, testLoginsEnabled, onChange }: { audit: Audit; host: string; testLoginsEnabled: boolean; onChange: () => void }) {
  const q = audit.questionnaire;
  const needLogin = needsTestLogin(q);
  const loginDone = !needLogin || !!audit.testLogin?.savedAt || !!audit.testLogin?.wipedAt;
  const delivered = audit.status === "delivered";
  const [editing, setEditing] = useState(!q);
  return (
    <ol className="mt-8 space-y-8 border-t border-border pt-8">
      <Step n={1} title="Answer the store questionnaire" done={!!q && !editing} active={!q || editing}>
        {(!q || editing) && !delivered ? (
          <QuestionnaireForm
            auditId={audit.id}
            initial={q}
            onSaved={() => {
              setEditing(false);
              onChange();
            }}
          />
        ) : q ? (
          <p className="text-sm text-ink-2/80">
            Signed by {q.signedBy}.{" "}
            {!delivered && (
              <button className="text-accent underline underline-offset-2" onClick={() => setEditing(true)}>
                Change answers
              </button>
            )}
          </p>
        ) : null}
      </Step>
      {needLogin && (
        <Step n={2} title="Share a test customer login" done={loginDone} active={!!q && !loginDone}>
          {!delivered && <TestLogin audit={audit} host={host} enabled={testLoginsEnabled} onChange={onChange} />}
          {audit.testLogin?.wipedAt && <p className="text-sm text-muted-foreground">Deleted from our systems on {date(audit.testLogin.wipedAt)}.</p>}
        </Step>
      )}
      <Step n={needLogin ? 3 : 2} title="We run the audit" done={delivered} active={!!q && loginDone && !delivered}>
        {!delivered && q && loginDone && (
          <p className="text-sm text-ink-2/80">
            We scan your store on desktop and mobile, a reviewer checks every finding and covers the checks a scan can&apos;t see, and we email you when
            your report is ready, usually within 48 hours.
          </p>
        )}
      </Step>
      <Step n={needLogin ? 4 : 3} title="Download your report and certificate" done={delivered} active={delivered}>
        {delivered && (
          <div className="flex flex-wrap gap-3">
            {audit.files.map((f) => (
              <Button key={f} asChild variant={f === "report.pdf" ? "accent" : "outline"}>
                <a href={`/api/account/audits/${audit.id}/files/${f}`}>
                  <Download /> {f === "report.pdf" ? "Evidence report (PDF)" : f === "certificate.pdf" ? "Self-audit statement (PDF)" : "Storefront badge (SVG)"}
                </a>
              </Button>
            ))}
            {audit.reportId && (
              <div className="w-full">
                <p className="text-sm text-ink-2">
                  Statement {audit.reportId}, delivered {audit.deliveredAt && date(audit.deliveredAt)}. Anyone can check it at{" "}
                  <a className="text-accent underline underline-offset-2" href={`/v/${audit.reportId}`}>
                    {site.url.replace(/^https?:\/\//, "")}/v/{audit.reportId}
                  </a>
                  .
                </p>
                <p className="mt-4 text-sm font-semibold text-ink">Show the badge on your store</p>
                <p className="mt-1 text-sm text-ink-2">Paste this into your footer. The badge links to your statement and updates itself if the statement expires.</p>
                <CopyLine
                  text={`<a href="${site.url}/v/${audit.reportId}" target="_blank" rel="noopener"><img src="${site.url}/v/${audit.reportId}/badge.svg" alt="Dark-pattern self-audit, checked with NudgeAudit" width="272" height="72"></a>`}
                />
              </div>
            )}
          </div>
        )}
      </Step>
    </ol>
  );
}

function YesNo({ name, label, value, onChange }: { name: string; label: string; value: boolean | null; onChange: (v: boolean) => void }) {
  return (
    <fieldset className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 last:border-b-0">
      <legend className="sr-only">{label}</legend>
      <span className="max-w-md text-sm">{label}</span>
      <div className="flex gap-2">
        {[true, false].map((v) => (
          <label
            key={String(v)}
            className={cn(
              "cursor-pointer rounded-lg border px-4 py-1.5 text-sm transition-colors",
              value === v ? "border-accent bg-accent-soft font-medium text-accent" : "border-border hover:bg-muted",
            )}
          >
            <input type="radio" name={name} className="sr-only" checked={value === v} onChange={() => onChange(v)} required />
            {v ? "Yes" : "No"}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function QuestionnaireForm({ auditId, initial, onSaved }: { auditId: string; initial: Questionnaire | null; onSaved: () => void }) {
  const [subs, setSubs] = useState<boolean | null>(initial?.sellsSubscriptions ?? null);
  const [trials, setTrials] = useState<boolean | null>(initial?.offersFreeTrials ?? null);
  const [renew, setRenew] = useState<boolean | null>(initial?.hasAutoRenewal ?? null);
  const [ads, setAds] = useState<boolean | null>(initial?.runsAds ?? null);
  const [checkout, setCheckout] = useState<boolean | null>(initial?.checkoutAddsCharges ?? null);
  const [links, setLinks] = useState((initial?.adLinks ?? []).join("\n"));
  const [signedBy, setSignedBy] = useState(initial?.signedBy ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="rounded-xl border border-border p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const r = await api(`audits/${auditId}/questionnaire`, "PUT", {
          sellsSubscriptions: subs,
          offersFreeTrials: trials,
          hasAutoRenewal: renew,
          runsAds: ads,
          checkoutAddsCharges: checkout,
          adLinks: links.split(/\s+/).filter(Boolean),
          signedBy,
          confirmed,
        });
        setBusy(false);
        if (!r.ok) return setError(r.error);
        onSaved();
      }}
    >
      <YesNo name="subs" label="Do you sell any subscription, membership or auto-replenish plan?" value={subs} onChange={setSubs} />
      <YesNo name="trials" label="Do you offer free trials?" value={trials} onChange={setTrials} />
      <YesNo name="renew" label="Do any of your plans renew automatically?" value={renew} onChange={setRenew} />
      <YesNo
        name="checkout"
        label="Does your checkout add any fee, charge or item that the shopper has not already seen in the cart? (For example a COD, platform or convenience fee, or a pre-ticked add-on.) We never enter your checkout, so the statement quotes your answer."
        value={checkout}
        onChange={setCheckout}
      />
      <YesNo name="ads" label="Do you run paid ads or offers that link to your store?" value={ads} onChange={setAds} />
      {ads && (
        <div className="py-3">
          <label htmlFor={`links-${auditId}`} className="text-sm">
            Links to 1–5 current ads or offers (one per line). We follow them to check the advertised product and price match your store.
          </label>
          <textarea
            id={`links-${auditId}`}
            rows={3}
            value={links}
            onChange={(e) => setLinks(e.target.value)}
            placeholder="https://www.instagram.com/p/…"
            className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      )}
      <div className="pt-4">
        <label htmlFor={`signer-${auditId}`} className="text-sm font-medium">
          Signed by (name, designation)
        </label>
        <Input id={`signer-${auditId}`} required placeholder="Asha Rao, Director" value={signedBy} onChange={(e) => setSignedBy(e.target.value)} className="mt-2 h-11" />
        <label className="mt-4 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} required />
          I confirm these answers are true for the store, and that I&apos;m authorised to give them. They will be quoted in the audit report.
        </label>
      </div>
      <ErrorText error={error} />
      <Button type="submit" className="mt-5" disabled={busy}>
        {busy && <Loader2 className="animate-spin" />} Save answers
      </Button>
    </form>
  );
}

function TestLogin({ audit, host, enabled, onChange }: { audit: Audit; host: string; enabled: boolean; onChange: () => void }) {
  const [loginUrl, setLoginUrl] = useState(`https://${host}/account/login`);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (audit.testLogin?.savedAt) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <CheckCircle2 className="size-4 text-accent" />
        <span>Saved and encrypted on {date(audit.testLogin.savedAt)}. We delete it when your audit is delivered.</span>
        <button
          className="text-accent underline underline-offset-2"
          onClick={async () => {
            await api(`audits/${audit.id}/test-login`, "DELETE");
            onChange();
          }}
        >
          Delete it now
        </button>
      </div>
    );
  }
  if (!enabled) return <p className="text-sm text-ink-2/80">Write to {site.contactEmail} and we&apos;ll arrange a safe way to share it.</p>;
  return (
    <form
      className="rounded-xl border border-border p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const r = await api(`audits/${audit.id}/test-login`, "PUT", { loginUrl, username, password, notes });
        setBusy(false);
        if (!r.ok) return setError(r.error);
        setPassword("");
        onChange();
      }}
    >
      <p className="flex items-start gap-2 text-sm text-ink-2/80">
        <KeyRound className="mt-0.5 size-4 shrink-0 text-accent" />
        Create a test customer account on your store with an active subscription or trial we can try to cancel. Never share a real customer&apos;s or
        an admin login. It is encrypted, only our reviewer can read it, and it is deleted when your audit is delivered.
      </p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <Input required value={loginUrl} onChange={(e) => setLoginUrl(e.target.value)} aria-label="Sign-in page" className="h-11 md:col-span-2" />
        <Input required placeholder="Test account email or username" value={username} onChange={(e) => setUsername(e.target.value)} aria-label="Username" className="h-11" autoComplete="off" />
        <Input required type="password" placeholder="Test account password" value={password} onChange={(e) => setPassword(e.target.value)} aria-label="Password" className="h-11" autoComplete="new-password" />
        <textarea
          placeholder="Anything we should know (optional), e.g. which plan to cancel"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="rounded-md border border-border bg-background px-3 py-2 text-sm md:col-span-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>
      <ErrorText error={error} />
      <Button type="submit" className="mt-4" disabled={busy}>
        {busy && <Loader2 className="animate-spin" />} Save test login
      </Button>
    </form>
  );
}
