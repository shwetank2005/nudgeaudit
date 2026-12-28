/**
 * The owner's private orders page (nudgeaudit.in/orders): every payment, store and audit, and what is due.
 * View only: refunds, deliveries and cancellations stay in the admin CLI.
 *
 * Who can open it:
 * 1. The session must belong to an address in ADMIN_EMAILS. Anyone else gets "not found". Empty = nobody.
 * 2. The session must also be unlocked with a code from an authenticator app, once every 12 hours.
 *    The first visit sets the app up. After that only `admin reset-authenticator` on the server can replace it.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AccountDb, AuditStatus } from "./accounts.js";
import type { Mailer } from "./mailer.js";
import type { PaymentRow } from "./payments.js";
import { type AuditKind, PLANS, type PlanId, type PurchaseRow } from "./plans.js";
import { decrypt, encrypt, hashToken, secretKey } from "./secrets.js";
import { checkTotp, newTotpSecret } from "./totp.js";

const HOUR = 3600_000;
export const DELIVERY_MS = 48 * HOUR;
const UNLOCK_MS = 12 * HOUR;
const MAX_WRONG = 5;
const LOCKOUT_MS = 15 * 60_000;

export function adminEmails(raw = process.env.ADMIN_EMAILS): Set<string> {
  return new Set((raw ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));
}

// ---- Second step: authenticator app -------------------------------------------

interface AuthenticatorRow { email: string; secret_enc: string; confirmed_at: string | null; last_step: number; wrong: number; locked_until: string | null }

export type CodeResult = { ok: true; firstTime: boolean } | { ok: false; error: string; locked?: boolean };

export class OwnerLock {
  constructor(
    private readonly a: AccountDb,
    private readonly key: Buffer,
    private readonly clock: () => Date = () => new Date(),
  ) {
    a.db.exec(`
      CREATE TABLE IF NOT EXISTS authenticators (email TEXT PRIMARY KEY, secret_enc TEXT NOT NULL, confirmed_at TEXT,
        last_step INTEGER NOT NULL DEFAULT 0, wrong INTEGER NOT NULL DEFAULT 0, locked_until TEXT);
      CREATE TABLE IF NOT EXISTS unlocked_sessions (token_hash TEXT PRIMARY KEY, expires_at TEXT NOT NULL);
    `);
  }
  private row(email: string) {
    return this.a.db.prepare("SELECT * FROM authenticators WHERE email = ?").get(email) as AuthenticatorRow | undefined;
  }
  isSetUp(email: string) {
    return !!this.row(email)?.confirmed_at;
  }

  /** A new key for the app, or null once one is confirmed: a confirmed key is never shown or replaced here. */
  beginSetup(email: string): string | null {
    if (this.isSetUp(email)) return null;
    const secret = newTotpSecret();
    this.a.db
      .prepare("INSERT INTO authenticators (email, secret_enc) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET secret_enc = excluded.secret_enc WHERE confirmed_at IS NULL")
      .run(email, encrypt(secret, this.key));
    return secret;
  }

  /** Checks a code and, if right, opens this session for 12 hours. Five wrong codes pause it for 15 minutes. */
  enterCode(email: string, session: string, code: string): CodeResult {
    const r = this.row(email);
    if (!r) return { ok: false, error: "Set up your authenticator app first." };
    const now = this.clock();
    if (r.locked_until && r.locked_until > now.toISOString()) return { ok: false, locked: true, error: "Too many wrong codes. Try again in 15 minutes." };
    const step = checkTotp(decrypt(r.secret_enc, this.key), code, now, r.last_step);
    if (step === null) {
      const wrong = r.wrong + 1;
      const lock = wrong >= MAX_WRONG;
      this.a.db
        .prepare("UPDATE authenticators SET wrong = ?, locked_until = ? WHERE email = ?")
        .run(lock ? 0 : wrong, lock ? new Date(now.getTime() + LOCKOUT_MS).toISOString() : null, email);
      return lock
        ? { ok: false, locked: true, error: "Too many wrong codes. Try again in 15 minutes." }
        : { ok: false, error: "That code didn't match. Wait for the next code in the app and try again." };
    }
    this.a.db
      .prepare("UPDATE authenticators SET confirmed_at = COALESCE(confirmed_at, ?), last_step = ?, wrong = 0, locked_until = NULL WHERE email = ?")
      .run(now.toISOString(), step, email);
    this.a.db.prepare("DELETE FROM unlocked_sessions WHERE expires_at < ?").run(now.toISOString());
    this.a.db
      .prepare("INSERT OR REPLACE INTO unlocked_sessions (token_hash, expires_at) VALUES (?, ?)")
      .run(hashToken(session), new Date(now.getTime() + UNLOCK_MS).toISOString());
    return { ok: true, firstTime: !r.confirmed_at };
  }

  isUnlocked(session: string): boolean {
    const r = this.a.db.prepare("SELECT expires_at FROM unlocked_sessions WHERE token_hash = ?").get(hashToken(session)) as { expires_at: string } | undefined;
    return !!r && r.expires_at > this.clock().toISOString();
  }
}

/** Admin CLI: for a lost phone. The next visit sets up a new app; every open page is locked. */
export function resetAuthenticator(a: AccountDb, email: string): boolean {
  const has = a.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'authenticators'").get();
  if (!has) return false;
  a.db.exec("DELETE FROM unlocked_sessions");
  return Number(a.db.prepare("DELETE FROM authenticators WHERE email = ?").run(email.trim().toLowerCase()).changes) > 0;
}

// ---- What the page shows --------------------------------------------------------

interface AuditInfo {
  id: string; status: AuditStatus; kind: AuditKind; created_at: string; first_answers_at: string | null; questionnaire_json: string | null;
  test_login_enc: string | null; test_login_wiped_at: string | null; delivered_at: string | null; report_id: string | null; withdrawn_at: string | null;
  purchase_id: string | null; store_id: string; host: string; email: string;
}

/**
 * When the promised 48 hours start: a re-scan when the store asks for it, a first audit when the store first
 * sends its answers (editing them later doesn't restart the clock). Null = waiting on the store.
 */
function clockStart(a: AuditInfo): string | null {
  return a.kind === "audit" ? a.first_answers_at : a.created_at;
}

function deliveryNotes(a: AuditInfo): string[] {
  if (a.kind === "quarterly") return ["Automatic re-scan found something new to check"];
  if (!a.first_answers_at) return ["The store hasn't sent its answers yet"];
  const q = a.questionnaire_json ? (JSON.parse(a.questionnaire_json) as { sellsSubscriptions?: boolean; offersFreeTrials?: boolean; hasAutoRenewal?: boolean }) : {};
  const needsLogin = q.sellsSubscriptions || q.offersFreeTrials || q.hasAutoRenewal;
  if (!needsLogin || a.test_login_enc) return [];
  return [a.test_login_wiped_at ? "The store deleted its test login" : "The store hasn't shared a test login yet"];
}

/** Everything on the page. Billing addresses and GSTINs are left out: they are on the invoices. */
export function ordersOverview(a: AccountDb, now = new Date()) {
  const db = a.db;
  const nowIso = now.toISOString();
  const all = <T>(sql: string) => db.prepare(sql).all() as unknown as T[];
  // These tables are only made once online payment is switched on.
  const has = (t: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  const payments = has("payments") ? all<PaymentRow>("SELECT * FROM payments ORDER BY created_at DESC") : [];
  const invoices = has("invoices") ? all<{ number: string; order_id: string; sent_at: string | null }>("SELECT number, order_id, sent_at FROM invoices") : [];
  const purchases = all<PurchaseRow & { email: string }>("SELECT p.*, u.email FROM purchases p JOIN users u ON u.id = p.user_id ORDER BY p.created_at DESC");
  const locks = all<{ purchase_id: string; store_id: string; host: string; released_at: string | null }>("SELECT purchase_id, store_id, host, released_at FROM plan_stores ORDER BY locked_at");
  const stores = all<{ id: string; host: string; verified_at: string | null; created_at: string; email: string }>(
    "SELECT s.id, s.host, s.verified_at, s.created_at, u.email FROM stores s JOIN users u ON u.id = s.user_id ORDER BY s.created_at DESC",
  );
  const audits = all<AuditInfo>(
    `SELECT a.*, s.host, u.email, COALESCE((SELECT MIN(l.at) FROM audit_log l WHERE l.audit_id = a.id AND l.event = 'questionnaire saved'), a.questionnaire_at) AS first_answers_at
     FROM audits a JOIN stores s ON s.id = a.store_id JOIN users u ON u.id = s.user_id ORDER BY a.created_at DESC`,
  );

  const purchaseById = new Map(purchases.map((p) => [p.id, p]));
  const paymentByPurchase = new Map(payments.filter((p) => p.purchase_id).map((p) => [p.purchase_id!, p]));
  const invoiceByOrder = new Map(invoices.map((i) => [i.order_id, i]));
  const buyerName = (p: PaymentRow | undefined) => (p ? (JSON.parse(p.buyer_json) as { name: string }).name : null);
  const planName = (id: PlanId) => PLANS[id]?.name ?? id;
  const cancelled = (purchaseId: string | null) => !!(purchaseId && purchaseById.get(purchaseId)?.cancelled_at);
  const auditPlan = (x: AuditInfo) => {
    const p = x.purchase_id ? purchaseById.get(x.purchase_id) : undefined;
    return { plan: p ? planName(p.plan) : null, name: p ? buyerName(paymentByPurchase.get(p.id)) : null };
  };

  const open = audits.filter((x) => x.status !== "delivered" && !cancelled(x.purchase_id));
  const due = open
    .flatMap((x) => {
      const start = clockStart(x);
      if (!start) return [];
      return [{ auditId: x.id, host: x.host, email: x.email, ...auditPlan(x), kind: x.kind, startedAt: start, dueAt: new Date(Date.parse(start) + DELIVERY_MS).toISOString(), notes: deliveryNotes(x) }];
    })
    .sort((x, y) => x.dueAt.localeCompare(y.dueAt));

  const waiting: { host: string | null; email: string; name: string | null; plan: string | null; step: string; since: string }[] = open
    .filter((x) => !clockStart(x))
    .map((x) => ({ host: x.host, email: x.email, ...auditPlan(x), step: "Answer the questionnaire", since: x.created_at }));
  const lockedStores = new Set(locks.filter((l) => !l.released_at).map((l) => l.store_id));
  for (const p of purchases) {
    if (p.cancelled_at || p.starts_at > nowIso || p.ends_at <= nowIso || locks.some((l) => l.purchase_id === p.id && !l.released_at)) continue;
    const s = stores.find((x) => x.email === p.email && !lockedStores.has(x.id));
    waiting.push({
      host: s?.host ?? null,
      email: p.email,
      name: buyerName(paymentByPurchase.get(p.id)),
      plan: planName(p.plan),
      step: !s ? "Sign in and add the store" : !s.verified_at ? "Prove they own the store" : "Start the audit",
      since: p.created_at,
    });
  }
  waiting.sort((x, y) => x.since.localeCompare(y.since));

  const orders = purchases.map((p) => {
    const pay = paymentByPurchase.get(p.id);
    const inv = pay ? invoiceByOrder.get(pay.order_id) : undefined;
    return {
      id: p.id,
      email: p.email,
      name: buyerName(pay),
      plan: planName(p.plan),
      paidAt: pay?.paid_at ?? p.created_at,
      amount: pay?.amount ?? null,
      paymentRef: p.payment_ref,
      online: !!pay,
      orderId: pay?.order_id ?? null,
      invoice: inv ? { number: inv.number, sent: !!inv.sent_at } : null,
      status: p.cancelled_at ? ("cancelled" as const) : p.ends_at <= nowIso ? ("ended" as const) : ("active" as const),
      endsAt: p.ends_at,
      storeSlots: p.store_slots,
      stores: locks.filter((l) => l.purchase_id === p.id && !l.released_at).map((l) => l.host),
    };
  });

  // An invoice takes a few seconds after the payment, so give it ten minutes before calling it missing.
  const settled = new Date(now.getTime() - 10 * 60_000).toISOString();
  // A wrong amount stays listed for 30 days, or until the plan is added by hand with that payment id.
  const monthAgo = new Date(now.getTime() - 30 * 24 * HOUR).toISOString();
  const problems = [
    ...payments
      .filter((p) => p.status === "mismatch" && p.created_at > monthAgo && !purchases.some((x) => x.payment_ref === p.payment_id))
      .map((p) => ({ title: `${p.email} paid an amount that doesn't match the order`, detail: `No plan was given. Check payment ${p.payment_id} in Razorpay.` })),
    ...orders
      .filter((o) => o.online && o.status !== "cancelled" && o.paidAt < settled && !o.invoice?.sent)
      .map((o) => ({ title: o.invoice ? `Invoice ${o.invoice.number} wasn't emailed to ${o.email}` : `No GST invoice for ${o.email}`, detail: `Order ${o.orderId}` })),
  ];

  const delivered = audits
    .filter((x) => x.status === "delivered" && x.delivered_at)
    .map((x) => {
      const start = clockStart(x);
      return { auditId: x.id, host: x.host, email: x.email, kind: x.kind, deliveredAt: x.delivered_at!, statement: x.report_id, withdrawn: !!x.withdrawn_at, late: !!start && Date.parse(x.delivered_at!) - Date.parse(start) > DELIVERY_MS };
    })
    .sort((x, y) => y.deliveredAt.localeCompare(x.deliveredAt));

  const everBought = new Set(purchases.map((p) => p.email));
  return {
    now: nowIso,
    received: orders.reduce((n, o) => n + (o.status === "cancelled" ? 0 : (o.amount ?? 0)), 0),
    problems,
    due,
    waiting,
    orders,
    delivered,
    unfinished: payments
      .filter((p) => p.status === "created" && !everBought.has(p.email))
      .map((p) => ({ orderId: p.order_id, email: p.email, name: buyerName(p), plan: planName(p.plan), amount: p.amount, at: p.created_at })),
    noPlan: stores.filter((s) => !everBought.has(s.email)).map((s) => ({ host: s.host, email: s.email, verified: !!s.verified_at, since: s.created_at })),
  };
}

// ---- Routes -----------------------------------------------------------------------

export interface OrdersRouteOptions {
  db: AccountDb;
  mailer: Mailer;
  siteUrl: string;
  log: (msg: string) => void;
  admins?: Set<string>;
  clock?: () => Date;
}

export function registerOrdersRoutes(app: FastifyInstance, o: OrdersRouteOptions) {
  const admins = o.admins ?? adminEmails();
  const key = secretKey();
  const clock = o.clock ?? (() => new Date());
  const lock = key ? new OwnerLock(o.db, key, clock) : null;

  /** The owner's session, or null after answering. Everyone else is told the page doesn't exist. */
  const owner = (req: FastifyRequest, reply: FastifyReply) => {
    const h = req.headers["x-session"];
    const session = typeof h === "string" ? h : undefined;
    const user = o.db.userForSession(session);
    if (!user || !session) {
      void reply.code(401).send({ error: "Please sign in again." });
      return null;
    }
    if (!admins.has(user.email)) {
      void reply.code(404).send({ error: "not found" });
      return null;
    }
    if (!lock) {
      void reply.code(503).send({ error: "ACCOUNT_SECRET isn't set on the server, so this page can't be locked safely." });
      return null;
    }
    return { email: user.email, session, lock };
  };

  app.get("/api/account/orders", async (req, reply) => {
    const me = owner(req, reply);
    if (!me) return reply;
    if (!me.lock.isUnlocked(me.session)) return reply.code(403).send({ step: me.lock.isSetUp(me.email) ? "code" : "setup" });
    return ordersOverview(o.db, clock());
  });

  app.post("/api/account/orders/setup", async (req, reply) => {
    const me = owner(req, reply);
    if (!me) return reply;
    const secret = me.lock.beginSetup(me.email);
    if (!secret) return reply.code(409).send({ error: "An authenticator app is already set up." });
    const label = encodeURIComponent(`NudgeAudit:${me.email}`);
    return { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=NudgeAudit` };
  });

  app.post<{ Body: { code?: string } }>("/api/account/orders/code", async (req, reply) => {
    const me = owner(req, reply);
    if (!me) return reply;
    const r = me.lock.enterCode(me.email, me.session, String(req.body?.code ?? "").replace(/\s/g, ""));
    if (!r.ok) return reply.code(r.locked ? 429 : 400).send({ error: r.error });
    if (r.firstTime) {
      const text = `An authenticator app was just set up for the private NudgeAudit orders page (${o.siteUrl.replace(/\/$/, "")}/orders).\n\nIf this wasn't you, someone else can read your email. Change your email password, then have the authenticator reset on the server.`;
      o.mailer
        .send({ to: me.email, subject: "Authenticator app set up for your NudgeAudit orders page", text, html: `<p>${text.replace(/\n\n/g, "</p><p>")}</p>` })
        .catch((e) => o.log(`authenticator mail failed: ${e instanceof Error ? e.message : e}`));
    }
    return { ok: true };
  });
}
