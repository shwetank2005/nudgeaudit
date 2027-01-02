/**
 * Plan limits: what each account has paid for, and what it has used.
 *
 * - Every audit needs an active purchase (recorded by an admin today, by Razorpay later).
 * - A purchase has store slots (Self-audit 1, Pro 3, Partner = its audit credits). A store takes a
 *   slot when its first audit starts and stays locked to that purchase until the purchase ends.
 *   Only an admin can release a slot, and the release is logged with a reason.
 * - A domain can be covered by only one account's active purchase at a time.
 * - Re-scans the store asks for are counted per store (Self-audit 1, Pro 4, Partner 1).
 * - Pro stores also get an automatic re-scan every 3 months (see quarterlyDue).
 * Every grant, lock, release and refusal is written to account_log.
 */
import { randomUUID } from "node:crypto";
import type { AccountDb } from "./accounts.js";

export type PlanId = "self_audit" | "pro" | "partner";
export type AuditKind = "audit" | "rescan" | "quarterly";

export const PLANS: Record<PlanId, { name: string; storeSlots: number; rescansPerStore: number; quarterly: boolean }> = {
  self_audit: { name: "Self-audit", storeSlots: 1, rescansPerStore: 1, quarterly: false },
  pro: { name: "Pro", storeSlots: 3, rescansPerStore: 4, quarterly: true },
  // A partner pack's store slots are its audit credits (10 by default).
  partner: { name: "Partner pack", storeSlots: 10, rescansPerStore: 1, quarterly: false },
};

const YEAR_MS = 365 * 24 * 3600_000;
export const QUARTER_MS = 91 * 24 * 3600_000;
export const QUARTERLY_SCANS_PER_YEAR = 4;

export interface PurchaseRow {
  id: string;
  user_id: string;
  plan: PlanId;
  store_slots: number;
  rescans_per_store: number;
  starts_at: string;
  ends_at: string;
  payment_ref: string | null;
  created_at: string;
  cancelled_at: string | null;
}
export interface LockRow {
  purchase_id: string;
  store_id: string;
  host: string;
  locked_at: string;
  released_at: string | null;
  release_reason: string | null;
}

export type StartResult = { ok: true; kind: AuditKind; purchaseId: string } | { ok: false; error: string };

export function migratePlans(db: AccountDb) {
  db.db.exec(`
    CREATE TABLE IF NOT EXISTS purchases (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), plan TEXT NOT NULL, store_slots INTEGER NOT NULL,
      rescans_per_store INTEGER NOT NULL, starts_at TEXT NOT NULL, ends_at TEXT NOT NULL, payment_ref TEXT,
      created_at TEXT NOT NULL, cancelled_at TEXT);
    CREATE TABLE IF NOT EXISTS plan_stores (
      purchase_id TEXT NOT NULL REFERENCES purchases(id), store_id TEXT NOT NULL REFERENCES stores(id), host TEXT NOT NULL,
      locked_at TEXT NOT NULL, released_at TEXT, release_reason TEXT, PRIMARY KEY (purchase_id, store_id));
    CREATE TABLE IF NOT EXISTS account_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, event TEXT NOT NULL, at TEXT NOT NULL);
  `);
  const cols = (db.db.prepare("PRAGMA table_info(audits)").all() as { name: string }[]).map((c) => c.name);
  if (!cols.includes("kind")) db.db.exec("ALTER TABLE audits ADD COLUMN kind TEXT NOT NULL DEFAULT 'audit'");
  if (!cols.includes("purchase_id")) db.db.exec("ALTER TABLE audits ADD COLUMN purchase_id TEXT");
}

export class Plans {
  constructor(
    private readonly a: AccountDb,
    private readonly clock: () => Date = () => new Date(),
  ) {
    migratePlans(a);
  }
  private get db() {
    return this.a.db;
  }
  private nowIso = () => this.clock().toISOString();

  log(userId: string | null, event: string) {
    this.db.prepare("INSERT INTO account_log (user_id, event, at) VALUES (?, ?, ?)").run(userId, event, this.nowIso());
  }

  /** Records a paid plan. Starts now (or `startsAt`) and runs for a year. */
  grant(userId: string, plan: PlanId, o: { paymentRef?: string; credits?: number; startsAt?: Date } = {}): PurchaseRow {
    const p = PLANS[plan];
    if (!p) throw new Error(`Unknown plan ${plan}`);
    const start = o.startsAt ?? this.clock();
    const slots = plan === "partner" ? (o.credits ?? p.storeSlots) : p.storeSlots;
    if (!Number.isInteger(slots) || slots < 1 || slots > 500) throw new Error("credits must be a whole number from 1 to 500");
    const row: PurchaseRow = {
      id: randomUUID(),
      user_id: userId,
      plan,
      store_slots: slots,
      rescans_per_store: p.rescansPerStore,
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + YEAR_MS).toISOString(),
      payment_ref: o.paymentRef ?? null,
      created_at: this.nowIso(),
      cancelled_at: null,
    };
    this.db
      .prepare("INSERT INTO purchases (id, user_id, plan, store_slots, rescans_per_store, starts_at, ends_at, payment_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(row.id, userId, plan, slots, row.rescans_per_store, row.starts_at, row.ends_at, row.payment_ref, row.created_at);
    this.log(userId, `purchase ${row.id}: ${p.name}, ${slots} store slot(s), ref ${row.payment_ref ?? "-"}, until ${row.ends_at.slice(0, 10)}`);
    return row;
  }

  cancel(purchaseId: string, reason: string) {
    const p = this.purchase(purchaseId);
    if (!p) throw new Error("No such purchase");
    this.db.prepare("UPDATE purchases SET cancelled_at = ? WHERE id = ?").run(this.nowIso(), purchaseId);
    this.log(p.user_id, `purchase ${purchaseId} cancelled: ${reason}`);
  }

  purchase(id: string): PurchaseRow | undefined {
    return this.db.prepare("SELECT * FROM purchases WHERE id = ?").get(id) as PurchaseRow | undefined;
  }

  /** Active = started, not ended, not cancelled. Oldest first. */
  activePurchases(userId: string): PurchaseRow[] {
    const now = this.nowIso();
    return this.db
      .prepare("SELECT * FROM purchases WHERE user_id = ? AND cancelled_at IS NULL AND starts_at <= ? AND ends_at > ? ORDER BY created_at")
      .all(userId, now, now) as unknown as PurchaseRow[];
  }

  allPurchases(userId: string): PurchaseRow[] {
    return this.db.prepare("SELECT * FROM purchases WHERE user_id = ? ORDER BY created_at").all(userId) as unknown as PurchaseRow[];
  }

  locks(purchaseId: string): LockRow[] {
    return this.db.prepare("SELECT * FROM plan_stores WHERE purchase_id = ? AND released_at IS NULL ORDER BY locked_at").all(purchaseId) as unknown as LockRow[];
  }

  /** Slots in use. A slot an admin released is free again (logged with a reason). */
  slotsUsed(purchaseId: string): number {
    return this.locks(purchaseId).length;
  }

  /** The active purchase this store is locked to, if any. */
  activeLock(storeId: string): (LockRow & { purchase: PurchaseRow }) | undefined {
    const now = this.nowIso();
    const row = this.db
      .prepare(
        `SELECT l.* FROM plan_stores l JOIN purchases p ON p.id = l.purchase_id
         WHERE l.store_id = ? AND l.released_at IS NULL AND p.cancelled_at IS NULL AND p.starts_at <= ? AND p.ends_at > ?
         ORDER BY l.locked_at LIMIT 1`,
      )
      .get(storeId, now, now) as LockRow | undefined;
    return row ? { ...row, purchase: this.purchase(row.purchase_id)! } : undefined;
  }

  /** Is this domain covered by another account's active purchase? */
  private hostTakenElsewhere(host: string, userId: string): boolean {
    const now = this.nowIso();
    return !!this.db
      .prepare(
        `SELECT 1 FROM plan_stores l JOIN purchases p ON p.id = l.purchase_id
         WHERE l.host = ? AND l.released_at IS NULL AND p.user_id <> ? AND p.cancelled_at IS NULL AND p.starts_at <= ? AND p.ends_at > ? LIMIT 1`,
      )
      .get(host, userId, now, now);
  }

  /** How many stores this account may have listed: its slots, or 1 before buying (to prove ownership first). */
  storeLimit(userId: string): number {
    return Math.max(1, this.activePurchases(userId).reduce((n, p) => n + p.store_slots, 0));
  }

  canAddStore(userId: string, currentCount: number): string | null {
    const limit = this.storeLimit(userId);
    if (currentCount < limit) return null;
    const plans = this.activePurchases(userId);
    this.log(userId, `refused: add store beyond limit ${limit}`);
    if (!plans.length) return "You can add one store before buying a plan. Buy a plan, or write to us, to add more.";
    return `Your plan covers ${limit} store${limit === 1 ? "" : "s"}. Write to us to upgrade.`;
  }

  private countAudits(storeId: string, purchaseId: string, kinds: AuditKind[]): number {
    const q = `SELECT COUNT(*) AS n FROM audits WHERE store_id = ? AND purchase_id = ? AND kind IN (${kinds.map(() => "?").join(",")})`;
    return (this.db.prepare(q).get(storeId, purchaseId, ...kinds) as { n: number }).n;
  }

  rescansLeft(storeId: string, purchase: PurchaseRow): number {
    return Math.max(0, purchase.rescans_per_store - this.countAudits(storeId, purchase.id, ["rescan"]));
  }

  /**
   * Decides whether a store's owner may start an audit now, and of which kind. Locks the store to a
   * purchase with a free slot on its first audit. Does not create the audit row.
   */
  startAudit(userId: string, store: { id: string; host: string }): StartResult {
    let lock = this.activeLock(store.id);
    if (lock && lock.purchase.user_id !== userId) lock = undefined;
    if (!lock) {
      const plans = this.activePurchases(userId);
      if (!plans.length) {
        this.log(userId, `refused: audit for ${store.host} without a plan`);
        return { ok: false, error: "Buy a plan to start your audit. Your audit starts as soon as the payment is confirmed." };
      }
      if (this.hostTakenElsewhere(store.host, userId)) {
        this.log(userId, `refused: ${store.host} is covered by another account`);
        return { ok: false, error: `${store.host} is already covered by another account's plan. Write to us if this is a mistake.` };
      }
      const free = plans.find((p) => this.slotsUsed(p.id) < p.store_slots);
      if (!free) {
        const total = plans.reduce((n, p) => n + p.store_slots, 0);
        this.log(userId, `refused: ${store.host}, all ${total} slot(s) in use`);
        return {
          ok: false,
          error: `Your plan covers ${total} store${total === 1 ? "" : "s"} and ${total === 1 ? "it is" : "all are"} in use until the plan ends. Write to us to upgrade.`,
        };
      }
      this.db.prepare("INSERT INTO plan_stores (purchase_id, store_id, host, locked_at) VALUES (?, ?, ?, ?)").run(free.id, store.id, store.host, this.nowIso());
      this.log(userId, `locked ${store.host} to purchase ${free.id} (${PLANS[free.plan].name}) until ${free.ends_at.slice(0, 10)}`);
      return { ok: true, kind: "audit", purchaseId: free.id };
    }
    const p = lock.purchase;
    if (this.countAudits(store.id, p.id, ["audit"]) === 0) return { ok: true, kind: "audit", purchaseId: p.id };
    if (this.rescansLeft(store.id, p) > 0) return { ok: true, kind: "rescan", purchaseId: p.id };
    this.log(userId, `refused: re-scan for ${store.host}, none left`);
    return { ok: false, error: `You've used ${p.rescans_per_store === 1 ? "the re-scan" : `all ${p.rescans_per_store} re-scans`} for ${store.host} in this plan year. Write to us for another.` };
  }

  /** Admin only: frees a store's slot (for example a domain change). Logged with the reason. */
  release(storeId: string, reason: string) {
    const lock = this.activeLock(storeId);
    if (!lock) throw new Error("That store isn't locked to an active plan.");
    if (reason.trim().length < 5) throw new Error("Give a reason (it is logged).");
    this.db.prepare("UPDATE plan_stores SET released_at = ?, release_reason = ? WHERE purchase_id = ? AND store_id = ?").run(this.nowIso(), reason.trim(), lock.purchase_id, storeId);
    this.log(lock.purchase.user_id, `released ${lock.host} from purchase ${lock.purchase_id}: ${reason.trim()}`);
  }

  /**
   * Pro stores due an automatic re-scan: every 91 days after the store was locked, up to 4 a year,
   * once its first audit has been delivered.
   */
  quarterlyDue(): { storeId: string; host: string; userId: string; email: string; purchaseId: string; number: number }[] {
    const now = this.clock().getTime();
    const nowIso = this.nowIso();
    const rows = this.db
      .prepare(
        `SELECT l.store_id, l.host, l.locked_at, p.id AS purchase_id, p.user_id, p.plan, u.email
         FROM plan_stores l JOIN purchases p ON p.id = l.purchase_id JOIN users u ON u.id = p.user_id
         WHERE l.released_at IS NULL AND p.cancelled_at IS NULL AND p.starts_at <= ? AND p.ends_at > ?`,
      )
      .all(nowIso, nowIso) as { store_id: string; host: string; locked_at: string; purchase_id: string; user_id: string; plan: PlanId; email: string }[];
    const due = [];
    for (const r of rows) {
      if (!PLANS[r.plan]?.quarterly) continue;
      const delivered = this.db.prepare("SELECT 1 FROM audits WHERE store_id = ? AND purchase_id = ? AND kind = 'audit' AND status = 'delivered' LIMIT 1").get(r.store_id, r.purchase_id);
      if (!delivered) continue;
      const owed = Math.min(QUARTERLY_SCANS_PER_YEAR, Math.floor((now - Date.parse(r.locked_at)) / QUARTER_MS));
      const done = this.countAudits(r.store_id, r.purchase_id, ["quarterly"]);
      if (done < owed) due.push({ storeId: r.store_id, host: r.host, userId: r.user_id, email: r.email, purchaseId: r.purchase_id, number: done + 1 });
    }
    return due;
  }

  /** What the account page shows. */
  summary(userId: string) {
    return this.activePurchases(userId).map((p) => ({
      id: p.id,
      plan: p.plan,
      name: PLANS[p.plan].name,
      startsAt: p.starts_at,
      endsAt: p.ends_at,
      storeSlots: p.store_slots,
      storesUsed: this.slotsUsed(p.id),
      rescansPerStore: p.rescans_per_store,
      quarterly: PLANS[p.plan].quarterly,
    }));
  }

  storeCoverage(storeId: string) {
    const lock = this.activeLock(storeId);
    if (!lock) return null;
    return { plan: lock.purchase.plan, name: PLANS[lock.purchase.plan].name, endsAt: lock.purchase.ends_at, rescansLeft: this.rescansLeft(storeId, lock.purchase), quarterly: PLANS[lock.purchase.plan].quarterly };
  }

  history(userId: string) {
    return this.db.prepare("SELECT event, at FROM account_log WHERE user_id = ? ORDER BY id").all(userId) as { event: string; at: string }[];
  }
}
