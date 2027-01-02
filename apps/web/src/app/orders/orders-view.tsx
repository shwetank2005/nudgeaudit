"use client";

import { AlertTriangle, CheckCircle2, Loader2, LogOut, RefreshCw, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { renderSVG } from "uqr";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Kind = "audit" | "rescan" | "quarterly";
type Due = { auditId: string; host: string; email: string; name: string | null; plan: string | null; kind: Kind; startedAt: string; dueAt: string; notes: string[] };
type Waiting = { host: string | null; email: string; name: string | null; plan: string | null; step: string; since: string };
type Order = {
  id: string;
  email: string;
  name: string | null;
  plan: string;
  paidAt: string;
  amount: number | null;
  paymentRef: string | null;
  online: boolean;
  invoice: { number: string; sent: boolean } | null;
  status: "active" | "ended" | "cancelled";
  endsAt: string;
  storeSlots: number;
  stores: string[];
};
type Delivered = { auditId: string; host: string; email: string; kind: Kind; deliveredAt: string; statement: string | null; withdrawn: boolean; late: boolean };
type Overview = {
  now: string;
  received: number;
  problems: { title: string; detail: string }[];
  due: Due[];
  waiting: Waiting[];
  orders: Order[];
  delivered: Delivered[];
  unfinished: { orderId: string; email: string; name: string | null; plan: string; amount: number; at: string }[];
  noPlan: { host: string; email: string; verified: boolean; since: string }[];
};
type State = { at: "loading" } | { at: "missing" } | { at: "error"; message: string } | { at: "setup" } | { at: "code" } | { at: "open"; data: Overview };

const HOUR = 3600_000;
const REFRESH_MS = 60_000;
const KIND: Record<Kind, string> = { audit: "First audit", rescan: "Re-scan", quarterly: "Automatic re-scan" };

const IST = { timeZone: "Asia/Kolkata" } as const;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { ...IST, day: "numeric", month: "short", year: "numeric" });
const dayTime = (iso: string) => new Date(iso).toLocaleString("en-IN", { ...IST, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0 })}`;

function span(ms: number) {
  const m = Math.floor(Math.abs(ms) / 60_000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 72 ? `${h} h ${m % 60} min` : `${Math.floor(h / 24)} days`;
}
const ago = (from: string, now: string) => {
  const d = Math.floor((Date.parse(now) - Date.parse(from)) / (24 * HOUR));
  return d < 1 ? "since today" : d === 1 ? "for 1 day" : `for ${d} days`;
};

async function post(path: string, body: unknown = {}) {
  const res = await fetch(`/api/account/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const json = ((await res?.json().catch(() => null)) ?? {}) as { error?: string; secret?: string; uri?: string };
  return { ok: !!res?.ok, ...json, error: json.error ?? "We couldn't reach the server. Please try again." };
}

export function OrdersView() {
  const router = useRouter();
  const [state, setState] = useState<State>({ at: "loading" });
  const [stale, setStale] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/account/orders", { cache: "no-store" }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (res?.status === 401) {
      window.dispatchEvent(new Event("na-auth"));
      return router.replace("/login");
    }
    if (res?.ok && json) {
      setStale(false);
      return setState({ at: "open", data: json as Overview });
    }
    if (res?.status === 404) return setState({ at: "missing" });
    if (res?.status === 403 && json?.step) return setState({ at: json.step === "setup" ? "setup" : "code" });
    // Keep showing the last good list, but say that it is old.
    setStale(true);
    setState((s) => (s.at === "open" ? s : { at: "error", message: json?.error ?? "We couldn't reach the server. Please try again." }));
  }, [router]);

  const open = state.at === "open";
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => void load(), REFRESH_MS);
    return () => clearInterval(t);
  }, [open, load]);

  if (state.at === "loading") return <Loader2 className="mx-auto size-6 animate-spin text-muted-foreground" aria-label="Loading" />;
  if (state.at === "missing")
    return (
      <div className="py-16 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
        <p className="mt-2 text-ink-2">There is nothing at this address.</p>
      </div>
    );
  if (state.at === "error")
    return (
      <div className="py-16 text-center">
        <p className="text-ink-2">{state.message}</p>
        <Button className="mt-4" variant="outline" onClick={() => void load()}>
          Try again
        </Button>
      </div>
    );
  if (state.at === "setup") return <Setup onDone={load} />;
  if (state.at === "code")
    return (
      <LockCard title="Enter your code" text="Open your authenticator app and type the 6-digit code for NudgeAudit. This page then stays open for 12 hours.">
        <CodeForm onDone={load} />
      </LockCard>
    );
  return <Orders data={state.data} stale={stale} onRefresh={load} />;
}

function LockCard({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-border bg-white p-8">
      <Smartphone className="size-7 text-accent" />
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-ink-2">{text}</p>
      {children}
    </div>
  );
}

function CodeForm({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="mt-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const r = await post("orders/code", { code });
        setBusy(false);
        if (r.ok) return onDone();
        setCode("");
        setError(r.error);
      }}
    >
      <label htmlFor="code" className="text-sm font-medium">
        6-digit code
      </label>
      <Input
        id="code"
        required
        autoFocus
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9 ]{6,7}"
        maxLength={7}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        className="mt-2 h-12 text-lg tabular-nums tracking-[0.2em]"
      />
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" className="mt-4 h-11 w-full" disabled={busy}>
        {busy && <Loader2 className="animate-spin" />} Open orders
      </Button>
    </form>
  );
}

function Setup({ onDone }: { onDone: () => void }) {
  const [app, setApp] = useState<{ secret: string; uri: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!app)
    return (
      <LockCard
        title="Lock this page to your phone"
        text="This page shows customers' names and payments, so it needs a code from your phone as well as your email. You set it up once, with an authenticator app such as Google Authenticator."
      >
        {error && (
          <p role="alert" className="mt-4 text-sm text-danger">
            {error}
          </p>
        )}
        <Button
          className="mt-6 h-11 w-full"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await post("orders/setup");
            setBusy(false);
            if (r.ok && r.secret && r.uri) return setApp({ secret: r.secret, uri: r.uri });
            setError(r.error);
          }}
        >
          {busy && <Loader2 className="animate-spin" />} Set it up
        </Button>
      </LockCard>
    );
  return (
    <LockCard title="Scan this with your app" text="In the authenticator app, tap + and scan the picture. Then type the code it shows.">
      <div className="mx-auto mt-6 w-52" role="img" aria-label="QR code for your authenticator app" dangerouslySetInnerHTML={{ __html: renderSVG(app.uri, { border: 1 }) }} />
      <p className="mt-4 text-sm text-ink-2">
        On this phone already?{" "}
        <a href={app.uri} className="text-accent underline underline-offset-2">
          Open the app
        </a>
        , or type this key into it:
      </p>
      <p className="mt-1 break-all font-mono text-sm">{app.secret.match(/.{4}/g)?.join(" ")}</p>
      <CodeForm onDone={onDone} />
    </LockCard>
  );
}

function Orders({ data, stale, onRefresh }: { data: Overview; stale: boolean; onRefresh: () => void }) {
  const router = useRouter();
  const late = data.due.filter((d) => d.dueAt <= data.now).length;
  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.025em]">Orders</h1>
          <p className={cn("mt-1 text-sm", stale ? "font-medium text-danger" : "text-muted-foreground")}>
            {stale ? "Couldn't refresh. This list is from" : "Updated"} {dayTime(data.now)} IST
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onRefresh}>
            <RefreshCw /> Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              await post("logout");
              window.dispatchEvent(new Event("na-auth"));
              router.replace("/login");
            }}
          >
            <LogOut /> Sign out
          </Button>
        </div>
      </div>

      {data.problems.length > 0 && (
        <section aria-label="Problems" className="space-y-2 rounded-2xl border border-danger/30 bg-danger-soft p-5">
          {data.problems.map((p) => (
            <div key={p.title + p.detail} className="flex gap-3 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />
              <p>
                <b className="font-semibold">{p.title}.</b> {p.detail}
              </p>
            </div>
          ))}
        </section>
      )}

      <Section title="Reports to deliver" count={data.due.length} note={late ? `${late} past the 48 hours we promise` : "Soonest first. We promise each one within 48 hours."} bad={late > 0}>
        {data.due.length === 0 ? (
          <p className="flex items-center gap-2 p-5 text-sm text-ink-2">
            <CheckCircle2 className="size-4 text-accent" /> Nothing is due.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {data.due.map((d) => (
              <DueRow key={d.auditId} due={d} now={data.now} />
            ))}
          </ul>
        )}
      </Section>

      <Section title="Waiting on the store" count={data.waiting.length} note="Paid, but the 48 hours haven't started.">
        {data.waiting.length > 0 && (
          <Table head={["Store", "Plan", "Their next step", "Waiting"]}>
            {data.waiting.map((w, i) => (
              <tr key={i}>
                <Who main={w.host ?? w.name ?? w.email} sub={w.host || w.name ? w.email : null} />
                <td>{w.plan ?? "-"}</td>
                <td className="font-medium">{w.step}</td>
                <td>{ago(w.since, data.now)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <Section title="All orders" count={data.orders.length} note={`${rupees(data.received)} received online, including GST. Cancelled orders aren't counted.`}>
        {data.orders.length > 0 && (
          <Table head={["Customer", "Plan", "Paid", "Amount", "Invoice", "Stores"]}>
            {data.orders.map((o) => (
              <tr key={o.id} className={o.status === "active" ? "" : "text-muted-foreground"}>
                <Who main={o.name ?? o.email} sub={o.name ? o.email : null} />
                <td>
                  {o.plan}
                  {o.status === "cancelled" && <Badge className="ml-2">Cancelled</Badge>}
                  <Sub>{o.status === "cancelled" ? null : `${o.status === "ended" ? "Ended" : "Until"} ${day(o.endsAt)}`}</Sub>
                </td>
                <td>
                  {day(o.paidAt)}
                  <Sub>{o.paymentRef}</Sub>
                </td>
                <td className="tabular-nums">{o.amount === null ? "Added by hand" : rupees(o.amount)}</td>
                <td>
                  {o.invoice?.number ?? "-"}
                  <Sub>{o.invoice ? (o.invoice.sent ? "Emailed" : "Not emailed") : null}</Sub>
                </td>
                <td>
                  {o.stores.length ? o.stores.join(", ") : "None yet"}
                  <Sub>{o.storeSlots > 1 ? `${o.stores.length} of ${o.storeSlots} used` : null}</Sub>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <Section title="Delivered" count={data.delivered.length}>
        {data.delivered.length > 0 && (
          <Table head={["Store", "Type", "Delivered", "Statement"]}>
            {data.delivered.map((d) => (
              <tr key={d.auditId}>
                <Who main={d.host} sub={d.email} />
                <td>{KIND[d.kind]}</td>
                <td>
                  {day(d.deliveredAt)}
                  {d.late && <Sub>After the 48 hours</Sub>}
                </td>
                <td>
                  {d.statement ? (
                    <a className="text-accent underline underline-offset-2" href={`/v/${d.statement}`}>
                      {d.statement}
                    </a>
                  ) : (
                    "-"
                  )}
                  {d.withdrawn && <Badge className="ml-2">Withdrawn</Badge>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <Section title="Not bought yet" count={data.unfinished.length + data.noPlan.length} note="Opened the payment window or added a store, but never paid.">
        {data.unfinished.length + data.noPlan.length > 0 && (
          <Table head={["Who", "What they did", "When"]}>
            {data.unfinished.map((u) => (
              <tr key={u.orderId}>
                <Who main={u.name ?? u.email} sub={u.name ? u.email : null} />
                <td>
                  Opened payment for {u.plan}, {rupees(u.amount)}
                  <Sub>{u.orderId}</Sub>
                </td>
                <td>{day(u.at)}</td>
              </tr>
            ))}
            {data.noPlan.map((s) => (
              <tr key={s.email + s.host}>
                <Who main={s.host} sub={s.email} />
                <td>{s.verified ? "Added the store and proved they own it" : "Added the store"}</td>
                <td>{day(s.since)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </div>
  );
}

function DueRow({ due, now }: { due: Due; now: string }) {
  const left = Date.parse(due.dueAt) - Date.parse(now);
  const late = left <= 0;
  const soon = !late && left < 12 * HOUR;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-5">
      <div className="min-w-0">
        <p className="text-lg font-semibold">{due.host}</p>
        <p className="break-words text-sm text-muted-foreground">
          {[KIND[due.kind], due.plan, due.name, due.email].filter(Boolean).join(" · ")}
        </p>
        {due.notes.map((n) => (
          <p key={n} className="mt-1 text-sm font-medium text-warning">
            {n}
          </p>
        ))}
      </div>
      <div className="sm:text-right">
        <p className={cn("text-lg font-semibold tabular-nums", late ? "text-danger" : soon ? "text-warning" : "text-ink")}>
          {late ? `Late by ${span(left)}` : `${span(left)} left`}
        </p>
        <p className="text-sm text-muted-foreground">Due {dayTime(due.dueAt)} IST</p>
      </div>
    </li>
  );
}

function Section({ title, count, note, bad, children }: { title: string; count: number; note?: string; bad?: boolean; children?: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-semibold">
        {title} <span className="font-normal tabular-nums text-muted-foreground">{count}</span>
      </h2>
      {note && <p className={cn("mt-0.5 text-sm", bad ? "font-medium text-danger" : "text-muted-foreground")}>{note}</p>}
      {children && <div className="mt-3 overflow-hidden rounded-2xl border border-border bg-white">{children}</div>}
    </section>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={head.join(", ")}>
      <table className="w-full min-w-[640px] text-left text-sm [&_td]:px-5 [&_td]:py-3.5 [&_td]:align-top [&_tr]:border-border [&_tbody_tr]:border-t">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-5 py-3 font-medium text-muted-foreground">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Who({ main, sub }: { main: string; sub: string | null }) {
  return (
    <td>
      <span className="font-medium">{main}</span>
      <Sub>{sub}</Sub>
    </td>
  );
}

function Sub({ children }: { children: React.ReactNode }) {
  return children ? <span className="block text-[13px] text-muted-foreground">{children}</span> : null;
}
