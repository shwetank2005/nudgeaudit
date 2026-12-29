/**
 * Store accounts for the paid audit: email sign-in links, stores (with proof of
 * ownership), audits, the store questionnaire and the store's test login.
 *
 * The web app proxies /api/account/* here and passes the visitor's session token
 * in the x-session header. The test login is encrypted with ACCOUNT_SECRET, is
 * never sent back to the browser, and is wiped when the audit is delivered.
 */
import { randomUUID } from "node:crypto";
import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import { createReadStream, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { isPublicHost, normalizeStoreUrl } from "./guard.js";
import type { Mailer } from "./mailer.js";
import type { Questionnaire } from "./manual.js";
import { adminEmails } from "./orders.js";
import { type AuditKind, migratePlans, Plans } from "./plans.js";
import { type BadgeState, renderStatusBadgeSvg, type StatementSummary, statementSummary } from "./report.js";
import type { ScanResult } from "./types.js";
import { decrypt, encrypt, hashToken, newToken, secretKey } from "./secrets.js";

const LINK_TTL_MS = 15 * 60_000;
const SESSION_TTL_MS = 30 * 24 * 3600_000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const AUDIT_FILES = ["report.pdf", "certificate.pdf", "badge.svg"] as const;

export type AuditStatus = "questionnaire" | "in_review" | "delivered";

export interface StoreQuestionnaire extends Questionnaire {
  signedBy: string;
  sellsSubscriptions: boolean;
  offersFreeTrials: boolean;
  hasAutoRenewal: boolean;
  runsAds: boolean;
  checkoutAddsCharges: boolean;
  adLinks: string[];
  confirmed: true;
}

interface UserRow { id: string; email: string }
interface StoreRow { id: string; user_id: string; host: string; business_name: string | null; verify_token: string; verified_at: string | null; verify_method: string | null; created_at: string }
interface AuditRow { id: string; store_id: string; status: AuditStatus; created_at: string; questionnaire_json: string | null; questionnaire_at: string | null; test_login_enc: string | null; test_login_at: string | null; test_login_wiped_at: string | null; report_id: string | null; delivered_at: string | null; kind: AuditKind; purchase_id: string | null; statement_json: string | null; withdrawn_at: string | null; withdrawn_reason: string | null }

export class AccountDb {
  readonly db: DatabaseSync;
  constructor(path: string) {
    mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS login_links (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT);
      CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS stores (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), host TEXT NOT NULL, business_name TEXT,
        verify_token TEXT NOT NULL, verified_at TEXT, verify_method TEXT, created_at TEXT NOT NULL, UNIQUE(user_id, host));
      CREATE TABLE IF NOT EXISTS audits (
        id TEXT PRIMARY KEY, store_id TEXT NOT NULL REFERENCES stores(id), status TEXT NOT NULL, created_at TEXT NOT NULL,
        questionnaire_json TEXT, questionnaire_at TEXT, test_login_enc TEXT, test_login_at TEXT, test_login_wiped_at TEXT,
        report_id TEXT, delivered_at TEXT);
      CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, audit_id TEXT, event TEXT NOT NULL, at TEXT NOT NULL);
    `);
    migratePlans(this);
    const cols = (this.db.prepare("PRAGMA table_info(audits)").all() as { name: string }[]).map((c) => c.name);
    for (const c of ["statement_json", "withdrawn_at", "withdrawn_reason"]) if (!cols.includes(c)) this.db.exec(`ALTER TABLE audits ADD COLUMN ${c} TEXT`);
    this.db.exec("CREATE INDEX IF NOT EXISTS audits_report ON audits(report_id)");
  }
  private now = () => new Date().toISOString();

  createLoginLink(email: string): string {
    const token = newToken();
    this.db.prepare("INSERT INTO login_links (token_hash, email, expires_at) VALUES (?, ?, ?)").run(hashToken(token), email, new Date(Date.now() + LINK_TTL_MS).toISOString());
    return token;
  }

  /** One-time: returns a new session token, or null if the link is unknown, used or expired. */
  redeemLoginLink(token: string): string | null {
    const h = hashToken(token);
    const row = this.db.prepare("SELECT * FROM login_links WHERE token_hash = ?").get(h) as { email: string; expires_at: string; used_at: string | null } | undefined;
    if (!row || row.used_at || row.expires_at < this.now()) return null;
    this.db.prepare("UPDATE login_links SET used_at = ? WHERE token_hash = ?").run(this.now(), h);
    let user = this.db.prepare("SELECT * FROM users WHERE email = ?").get(row.email) as UserRow | undefined;
    if (!user) {
      user = { id: randomUUID(), email: row.email };
      this.db.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(user.id, user.email, this.now());
    }
    const session = newToken();
    this.db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(hashToken(session), user.id, new Date(Date.now() + SESSION_TTL_MS).toISOString());
    return session;
  }

  userForSession(token: string | undefined): UserRow | null {
    if (!token) return null;
    const row = this.db.prepare("SELECT u.id, u.email, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?").get(hashToken(token)) as (UserRow & { expires_at: string }) | undefined;
    return row && row.expires_at > this.now() ? { id: row.id, email: row.email } : null;
  }

  endSession(token: string) {
    this.db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
  }

  addStore(userId: string, host: string, businessName: string | null): StoreRow {
    const existing = this.db.prepare("SELECT * FROM stores WHERE user_id = ? AND host = ?").get(userId, host) as StoreRow | undefined;
    if (existing) return existing;
    const row: StoreRow = { id: randomUUID(), user_id: userId, host, business_name: businessName, verify_token: `na-${newToken().slice(0, 20)}`, verified_at: null, verify_method: null, created_at: this.now() };
    this.db.prepare("INSERT INTO stores (id, user_id, host, business_name, verify_token, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(row.id, userId, host, businessName, row.verify_token, row.created_at);
    return row;
  }

  userByEmail(email: string): UserRow | undefined {
    return this.db.prepare("SELECT id, email FROM users WHERE email = ?").get(email.trim().toLowerCase()) as UserRow | undefined;
  }

  /** Admin: creates the account if it doesn't exist yet (for recording a payment before first sign-in). */
  ensureUser(email: string): UserRow {
    const e = email.trim().toLowerCase();
    if (!EMAIL.test(e)) throw new Error("Not a valid email address");
    const found = this.userByEmail(e);
    if (found) return found;
    const user = { id: randomUUID(), email: e };
    this.db.prepare("INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)").run(user.id, user.email, this.now());
    return user;
  }

  storeById(id: string): StoreRow | undefined {
    return this.db.prepare("SELECT * FROM stores WHERE id = ?").get(id) as StoreRow | undefined;
  }

  store(userId: string, id: string): StoreRow | undefined {
    return this.db.prepare("SELECT * FROM stores WHERE id = ? AND user_id = ?").get(id, userId) as StoreRow | undefined;
  }

  stores(userId: string): StoreRow[] {
    return this.db.prepare("SELECT * FROM stores WHERE user_id = ? ORDER BY created_at").all(userId) as unknown as StoreRow[];
  }

  markVerified(id: string, method: string) {
    this.db.prepare("UPDATE stores SET verified_at = ?, verify_method = ? WHERE id = ?").run(this.now(), method, id);
  }

  createAudit(storeId: string, kind: AuditKind = "audit", purchaseId: string | null = null, status: AuditStatus = "questionnaire"): AuditRow {
    const id = randomUUID();
    this.db.prepare("INSERT INTO audits (id, store_id, status, created_at, kind, purchase_id) VALUES (?, ?, ?, ?, ?, ?)").run(id, storeId, status, this.now(), kind, purchaseId);
    this.log(id, `created (${kind})`);
    return this.auditById(id)!;
  }

  auditById(id: string): AuditRow | undefined {
    return this.db.prepare("SELECT * FROM audits WHERE id = ?").get(id) as AuditRow | undefined;
  }

  /** Audit only if it belongs to one of the user's stores. */
  audit(userId: string, id: string): (AuditRow & { host: string }) | undefined {
    return this.db.prepare("SELECT a.*, s.host FROM audits a JOIN stores s ON s.id = a.store_id WHERE a.id = ? AND s.user_id = ?").get(id, userId) as (AuditRow & { host: string }) | undefined;
  }

  audits(storeId: string): AuditRow[] {
    return this.db.prepare("SELECT * FROM audits WHERE store_id = ? ORDER BY created_at DESC").all(storeId) as unknown as AuditRow[];
  }

  allAudits(): (AuditRow & { host: string; email: string })[] {
    return this.db.prepare("SELECT a.*, s.host, u.email FROM audits a JOIN stores s ON s.id = a.store_id JOIN users u ON u.id = s.user_id ORDER BY a.created_at DESC").all() as unknown as (AuditRow & { host: string; email: string })[];
  }

  saveQuestionnaire(id: string, q: StoreQuestionnaire) {
    this.db.prepare("UPDATE audits SET questionnaire_json = ?, questionnaire_at = ?, status = CASE WHEN status = 'questionnaire' THEN 'in_review' ELSE status END WHERE id = ?").run(JSON.stringify(q), this.now(), id);
    this.log(id, "questionnaire saved");
  }

  saveTestLogin(id: string, enc: string) {
    this.db.prepare("UPDATE audits SET test_login_enc = ?, test_login_at = ?, test_login_wiped_at = NULL WHERE id = ?").run(enc, this.now(), id);
    this.log(id, "test login saved");
  }

  wipeTestLogin(id: string) {
    this.db.prepare("UPDATE audits SET test_login_enc = NULL, test_login_wiped_at = ? WHERE id = ? AND test_login_enc IS NOT NULL").run(this.now(), id);
    this.log(id, "test login wiped");
  }

  markDelivered(id: string, reportId: string, statement: StatementSummary | null = null) {
    this.db.prepare("UPDATE audits SET status = 'delivered', delivered_at = ?, report_id = ?, statement_json = ? WHERE id = ?").run(this.now(), reportId, statement ? JSON.stringify(statement) : null, id);
    this.log(id, "delivered");
  }

  /** The delivered audit behind a statement number, with its store and owner. */
  auditByReportId(reportId: string): (AuditRow & { host: string; business_name: string | null; email: string }) | undefined {
    return this.db
      .prepare("SELECT a.*, s.host, s.business_name, u.email FROM audits a JOIN stores s ON s.id = a.store_id JOIN users u ON u.id = s.user_id WHERE a.report_id = ? AND a.status = 'delivered' ORDER BY a.delivered_at DESC LIMIT 1")
      .get(reportId) as (AuditRow & { host: string; business_name: string | null; email: string }) | undefined;
  }

  withdraw(reportId: string, reason: string): boolean {
    const a = this.auditByReportId(reportId);
    if (!a) return false;
    this.db.prepare("UPDATE audits SET withdrawn_at = ?, withdrawn_reason = ? WHERE id = ?").run(this.now(), reason, a.id);
    this.log(a.id, `statement withdrawn: ${reason}`);
    return true;
  }

  storeOwner(storeId: string): UserRow | undefined {
    return this.db.prepare("SELECT u.id, u.email FROM stores s JOIN users u ON u.id = s.user_id WHERE s.id = ?").get(storeId) as UserRow | undefined;
  }

  log(auditId: string, event: string) {
    this.db.prepare("INSERT INTO audit_log (audit_id, event, at) VALUES (?, ?, ?)").run(auditId, event, this.now());
  }
}

/** The email's domain is the store's domain (or a parent of it), e.g. founder@brand.in for shop.brand.in. */
export function emailMatchesHost(email: string, host: string): boolean {
  const domain = email.split("@")[1]?.toLowerCase() ?? "";
  const h = host.toLowerCase().replace(/^www\./, "");
  return !!domain && domain.includes(".") && (h === domain || h.endsWith(`.${domain}`));
}

/** Looks for <meta name="nudgeaudit-verify" content="TOKEN"> on the store's home page. */
export function pageHasToken(html: string, token: string): boolean {
  const re = /<meta\s+[^>]*>/gi;
  for (const tag of html.match(re) ?? []) {
    if (/name\s*=\s*["']nudgeaudit-verify["']/i.test(tag) && new RegExp(`content\\s*=\\s*["']${token}["']`).test(tag)) return true;
  }
  return false;
}

async function fetchHome(host: string): Promise<string | null> {
  let url = `https://${host}/`;
  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(url);
    if (!(await isPublicHost(u.hostname))) return null;
    const res = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(12_000), headers: { "user-agent": "NudgeAuditBot/0.1 (ownership check)" } });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, u).toString();
      continue;
    }
    if (!res.ok || !res.body) return null;
    const reader = res.body.getReader();
    let text = "";
    const dec = new TextDecoder();
    while (text.length < 600_000) {
      const { value, done } = await reader.read();
      if (done) break;
      text += dec.decode(value, { stream: true });
      if (/<\/head>/i.test(text)) break;
    }
    await reader.cancel().catch(() => undefined);
    return text;
  }
  return null;
}

function parseQuestionnaire(b: unknown): StoreQuestionnaire | string {
  const q = (b ?? {}) as Record<string, unknown>;
  for (const k of ["sellsSubscriptions", "offersFreeTrials", "hasAutoRenewal", "runsAds", "checkoutAddsCharges"]) if (typeof q[k] !== "boolean") return `Answer every question (${k}).`;
  const signedBy = String(q.signedBy ?? "").trim();
  if (signedBy.length < 3 || signedBy.length > 120 || !signedBy.includes(",")) return "Enter the signer's name and designation, for example “Asha Rao, Director”.";
  if (q.confirmed !== true) return "Tick the box to confirm the answers are true.";
  const adLinks = Array.isArray(q.adLinks) ? q.adLinks.map((x) => String(x).trim()).filter(Boolean) : [];
  if (adLinks.length > 5 || adLinks.some((l) => !/^https:\/\/\S+$/.test(l) || l.length > 500)) return "Ad links must be up to 5 https:// links.";
  if (q.runsAds === true && adLinks.length === 0) return "Add at least one link to a current ad or offer.";
  return { signedBy, sellsSubscriptions: q.sellsSubscriptions as boolean, offersFreeTrials: q.offersFreeTrials as boolean, hasAutoRenewal: q.hasAutoRenewal as boolean, runsAds: q.runsAds as boolean, checkoutAddsCharges: q.checkoutAddsCharges as boolean, adLinks, confirmed: true };
}

export interface AccountRouteOptions {
  db: AccountDb;
  /** Where delivered audit files live: <dataDir>/audits/<auditId>/ */
  dataDir: string;
  siteUrl: string;
  mailer: Mailer;
  clientIp: (req: FastifyRequest) => string;
  log: (msg: string) => void;
  /** Where "a store is waiting" alerts go. Defaults to ALERT_EMAIL, then hello@nudgeaudit.in. */
  alertEmail?: string;
}

export function registerAccountRoutes(app: FastifyInstance, o: AccountRouteOptions) {
  const { db } = o;
  const plans = new Plans(db);
  const admins = adminEmails();
  const key = secretKey();
  const session = (req: FastifyRequest) => {
    const t = req.headers["x-session"];
    return typeof t === "string" ? t : undefined;
  };
  const authed = (req: FastifyRequest, reply: FastifyReply) => {
    const user = db.userForSession(session(req));
    if (!user) void reply.code(401).send({ error: "Please sign in again." });
    return user;
  };
  const alertTo = o.alertEmail ?? process.env.ALERT_EMAIL ?? "hello@nudgeaudit.in";
  const alert = (subject: string, lines: string[]) => {
    const text = `${lines.join("\n")}\n\nSee all orders and audits: ${o.siteUrl.replace(/\/$/, "")}/orders`;
    void o.mailer
      .send({ to: alertTo, subject: `[NudgeAudit] ${subject}`, text, html: `<pre style="font:14px/1.5 ui-monospace,monospace">${text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!)}</pre>` })
      .catch((e) => o.log(`alert mail failed: ${e instanceof Error ? e.message : e}`));
  };

  // ---- Public statement check (nudgeaudit.in/v/<id>) --------------------------
  app.get<{ Params: { id: string } }>(
    "/api/verify/:id",
    { config: { rateLimit: { max: 60, timeWindow: "1 minute", keyGenerator: o.clientIp } } },
    async (req, reply) => {
      const v = await verifyStatement(db, o.dataDir, req.params.id);
      if (!v) return reply.code(404).send({ error: "not found" });
      return reply.header("cache-control", "public, max-age=300").send(v);
    },
  );

  app.get<{ Params: { id: string } }>(
    "/api/verify/:id/badge.svg",
    { config: { rateLimit: { max: 120, timeWindow: "1 minute", keyGenerator: o.clientIp } } },
    async (req, reply) => {
      const svg = await statusBadge(db, o.dataDir, req.params.id);
      if (!svg) return reply.code(404).send({ error: "not found" });
      return reply.header("content-type", "image/svg+xml").header("cache-control", "public, max-age=3600").send(svg);
    },
  );

  const auditView = (a: ReturnType<AccountDb["auditById"]> & object) => ({
    id: a.id,
    kind: a.kind,
    status: a.status,
    createdAt: a.created_at,
    questionnaire: a.questionnaire_json ? JSON.parse(a.questionnaire_json) : null,
    testLogin: a.test_login_enc ? { savedAt: a.test_login_at } : a.test_login_wiped_at ? { wipedAt: a.test_login_wiped_at } : null,
    reportId: a.report_id,
    deliveredAt: a.delivered_at,
    files: a.status === "delivered" ? AUDIT_FILES.filter((f) => existsSync(join(o.dataDir, "audits", a.id, f))) : [],
  });

  app.post<{ Body: { email?: string } }>(
    "/api/account/login",
    { config: { rateLimit: { max: 5, timeWindow: "15 minutes", keyGenerator: o.clientIp } } },
    async (req, reply) => {
      const email = String(req.body?.email ?? "").trim().toLowerCase();
      if (!EMAIL.test(email) || email.length > 200) return reply.code(400).send({ error: "Enter a valid email address." });
      const token = db.createLoginLink(email);
      const link = `${o.siteUrl.replace(/\/$/, "")}/auth/verify?token=${encodeURIComponent(token)}`;
      try {
        await o.mailer.send({
          to: email,
          subject: "Your NudgeAudit sign-in link",
          text: `Sign in to NudgeAudit:\n${link}\n\nThe link works once and expires in 15 minutes. If you didn't ask for it, ignore this email.`,
          html: `<p>Sign in to NudgeAudit:</p><p><a href="${link}">Sign in</a></p><p style="color:#5B6B78">The link works once and expires in 15 minutes. If you didn't ask for it, ignore this email.</p>`,
        });
      } catch (e) {
        o.log(`login mail failed: ${e instanceof Error ? e.message : e}`);
        return reply.code(503).send({ error: "We couldn't send the email. Please try again in a minute." });
      }
      // Same answer whether or not the address has an account.
      return { ok: true };
    },
  );

  app.post<{ Body: { token?: string } }>(
    "/api/account/verify",
    { config: { rateLimit: { max: 20, timeWindow: "15 minutes", keyGenerator: o.clientIp } } },
    async (req, reply) => {
      const s = db.redeemLoginLink(String(req.body?.token ?? ""));
      if (!s) return reply.code(400).send({ error: "This sign-in link has expired or was already used." });
      return { session: s, owner: admins.has(db.userForSession(s)?.email ?? "") };
    },
  );

  app.post("/api/account/logout", async (req) => {
    const t = session(req);
    if (t) db.endSession(t);
    return { ok: true };
  });

  app.get("/api/account/me", async (req, reply) => {
    const user = authed(req, reply);
    if (!user) return;
    return {
      email: user.email,
      ...(admins.has(user.email) ? { owner: true } : {}),
      testLoginsEnabled: !!key,
      plans: plans.summary(user.id),
      storeLimit: plans.storeLimit(user.id),
      stores: db.stores(user.id).map((s) => ({
        id: s.id,
        host: s.host,
        businessName: s.business_name,
        verified: !!s.verified_at,
        verifyMethod: s.verify_method,
        verifyToken: s.verified_at ? null : s.verify_token,
        coverage: plans.storeCoverage(s.id),
        audits: db.audits(s.id).map(auditView),
      })),
    };
  });

  app.post<{ Body: { url?: string; businessName?: string } }>("/api/account/stores", async (req, reply) => {
    const user = authed(req, reply);
    if (!user) return;
    let host: string;
    try {
      host = normalizeStoreUrl(String(req.body?.url ?? "")).host.replace(/^www\./, "").toLowerCase();
    } catch (e) {
      return reply.code(400).send({ error: e instanceof Error ? e.message : "Invalid address" });
    }
    const name = String(req.body?.businessName ?? "").trim().slice(0, 160) || null;
    const mine = db.stores(user.id);
    if (!mine.some((x) => x.host === host)) {
      const refused = plans.canAddStore(user.id, mine.length);
      if (refused) return reply.code(402).send({ error: refused });
    }
    const s = db.addStore(user.id, host, name);
    if (!s.verified_at && emailMatchesHost(user.email, host)) db.markVerified(s.id, "email_domain");
    return { id: s.id };
  });

  app.post<{ Params: { id: string } }>(
    "/api/account/stores/:id/verify",
    { config: { rateLimit: { max: 10, timeWindow: "15 minutes", keyGenerator: o.clientIp } } },
    async (req, reply) => {
      const user = authed(req, reply);
      if (!user) return;
      const s = db.store(user.id, req.params.id);
      if (!s) return reply.code(404).send({ error: "not found" });
      if (s.verified_at) return { verified: true };
      let html: string | null = null;
      try {
        html = await fetchHome(s.host);
      } catch {
        html = null;
      }
      if (!html) return reply.code(400).send({ error: `We couldn't load https://${s.host}/. Check the address and try again.` });
      if (!pageHasToken(html, s.verify_token)) return reply.code(400).send({ error: "We loaded your home page but didn't find the tag yet. Theme changes can take a minute to go live." });
      db.markVerified(s.id, "meta_tag");
      return { verified: true };
    },
  );

  app.post<{ Params: { id: string } }>("/api/account/stores/:id/audits", async (req, reply) => {
    const user = authed(req, reply);
    if (!user) return;
    const s = db.store(user.id, req.params.id);
    if (!s) return reply.code(404).send({ error: "not found" });
    if (!s.verified_at) return reply.code(400).send({ error: "Confirm you own this store first." });
    const open = db.audits(s.id).find((a) => a.status !== "delivered");
    if (open) return { id: open.id };
    const allowed = plans.startAudit(user.id, s);
    if (!allowed.ok) return reply.code(402).send({ error: allowed.error });
    const created = db.createAudit(s.id, allowed.kind, allowed.purchaseId);
    alert(`${allowed.kind === "rescan" ? "Re-scan requested" : "Audit started"}: ${s.host}`, [`Store: ${s.host}`, `Account: ${user.email}`, `Audit: ${created.id} (${allowed.kind})`, "", "Next: the store fills in the questionnaire. You'll get another email when it does."]);
    return { id: created.id };
  });

  app.put<{ Params: { id: string } }>("/api/account/audits/:id/questionnaire", async (req, reply) => {
    const user = authed(req, reply);
    if (!user) return;
    const a = db.audit(user.id, req.params.id);
    if (!a) return reply.code(404).send({ error: "not found" });
    if (a.status === "delivered") return reply.code(400).send({ error: "This audit has been delivered. Start a new one to change answers." });
    const q = parseQuestionnaire(req.body);
    if (typeof q === "string") return reply.code(400).send({ error: q });
    const first = !a.questionnaire_json;
    db.saveQuestionnaire(a.id, q);
    if (first)
      alert(`Ready for review: ${a.host}`, [
        `Store: ${a.host}`,
        `Account: ${user.email}`,
        `Audit: ${a.id} (${a.kind})`,
        `Signed by: ${q.signedBy}`,
        `Test login needed: ${q.sellsSubscriptions || q.offersFreeTrials || q.hasAutoRenewal ? "yes" : "no"}`,
        "",
        "The site promises delivery within 48 hours. Run the full scan, review it, then: admin deliver " + a.id + " <scanDir>",
      ]);
    return { ok: true };
  });

  app.put<{ Params: { id: string }; Body: { loginUrl?: string; username?: string; password?: string; notes?: string } }>("/api/account/audits/:id/test-login", async (req, reply) => {
    const user = authed(req, reply);
    if (!user) return;
    if (!key) return reply.code(503).send({ error: "Test logins can't be accepted right now. Please write to us." });
    const a = db.audit(user.id, req.params.id);
    if (!a) return reply.code(404).send({ error: "not found" });
    if (a.status === "delivered") return reply.code(400).send({ error: "This audit has been delivered." });
    const b = req.body ?? {};
    const username = String(b.username ?? "").trim();
    const password = String(b.password ?? "");
    const notes = String(b.notes ?? "").trim().slice(0, 1000);
    let loginUrl: URL;
    try {
      loginUrl = new URL(String(b.loginUrl ?? ""));
    } catch {
      return reply.code(400).send({ error: "Enter the full sign-in page address, starting with https://" });
    }
    const h = loginUrl.hostname.replace(/^www\./, "");
    if (loginUrl.protocol !== "https:" || !(h === a.host || h.endsWith(`.${a.host}`) || a.host.endsWith(`.${h}`))) return reply.code(400).send({ error: `The sign-in page must be on ${a.host}.` });
    if (!username || !password || username.length > 200 || password.length > 200) return reply.code(400).send({ error: "Enter the test account's username and password." });
    db.saveTestLogin(a.id, encrypt(JSON.stringify({ loginUrl: loginUrl.toString(), username, password, notes }), key));
    return { ok: true };
  });

  app.delete<{ Params: { id: string } }>("/api/account/audits/:id/test-login", async (req, reply) => {
    const user = authed(req, reply);
    if (!user) return;
    const a = db.audit(user.id, req.params.id);
    if (!a) return reply.code(404).send({ error: "not found" });
    db.wipeTestLogin(a.id);
    return { ok: true };
  });

  app.get<{ Params: { id: string; file: string } }>("/api/account/audits/:id/files/:file", async (req, reply) => {
    const user = authed(req, reply);
    if (!user) return;
    const a = db.audit(user.id, req.params.id);
    const file = req.params.file as (typeof AUDIT_FILES)[number];
    if (!a || a.status !== "delivered" || !AUDIT_FILES.includes(file)) return reply.code(404).send({ error: "not found" });
    const p = join(o.dataDir, "audits", a.id, file);
    if (!existsSync(p)) return reply.code(404).send({ error: "not found" });
    const type = file.endsWith(".pdf") ? "application/pdf" : "image/svg+xml";
    return reply
      .header("content-type", type)
      .header("content-disposition", `attachment; filename="nudgeaudit-${a.host}-${file}"`)
      .header("cache-control", "private, no-store")
      .send(createReadStream(p));
  });
}

/** Reviewer-side helpers used by the admin CLI. */
export function readTestLogin(db: AccountDb, auditId: string): { loginUrl: string; username: string; password: string; notes: string } | null {
  const a = db.auditById(auditId);
  const key = secretKey();
  if (!a?.test_login_enc || !key) return null;
  db.log(auditId, "test login read by reviewer");
  return JSON.parse(decrypt(a.test_login_enc, key));
}

export interface DeliverNotify {
  mailer: Mailer;
  siteUrl: string;
  log?: (msg: string) => void;
}

/**
 * Publishes the files to the store's account and wipes its test login. With `notify`,
 * emails the store owner that the report is ready. Refuses files made for another website.
 */
export async function deliverAudit(db: AccountDb, dataDir: string, auditId: string, scanDir: string, reportId: string, notify?: DeliverNotify) {
  const audit = db.auditById(auditId);
  if (!audit) throw new Error(`No audit ${auditId}`);
  const store = db.storeById(audit.store_id)!;
  let statement: StatementSummary | null = null;
  if (existsSync(join(scanDir, "result.json"))) {
    const r = JSON.parse(await readFile(join(scanDir, "result.json"), "utf8")) as ScanResult;
    const bare = (h: string) => h.toLowerCase().replace(/^www\./, "");
    if (bare(r.host) !== bare(store.host)) throw new Error(`These files are for ${r.host}, but audit ${auditId} is for ${store.host}. Nothing was delivered.`);
    statement = statementSummary(r, store.business_name);
  }
  const out = join(dataDir, "audits", auditId);
  await mkdir(out, { recursive: true });
  for (const f of AUDIT_FILES) await copyFile(join(scanDir, f), join(out, f));
  // Kept (not downloadable) so the next automatic re-scan can say what changed.
  if (existsSync(join(scanDir, "result.json"))) await copyFile(join(scanDir, "result.json"), join(out, "result.json"));
  db.markDelivered(auditId, reportId, statement);
  db.wipeTestLogin(auditId);
  if (notify) {
    const owner = db.storeOwner(audit.store_id);
    const site = notify.siteUrl.replace(/\/$/, "");
    if (owner) {
      await notify.mailer
        .send({
          to: owner.email,
          subject: `Your NudgeAudit report for ${store.host} is ready`,
          text: `Your dark-pattern self-audit report for ${store.host} is ready (statement ${reportId}).\n\nDownload the evidence report, your statement and your badge from your account: ${site}/account\n\nAnyone can check your statement at ${site}/v/${reportId}\n\nQuestions? Reply to this email.`,
          html: `<p>Your dark-pattern self-audit report for <b>${store.host}</b> is ready (statement ${reportId}).</p><p><a href="${site}/account">Open your account</a> to download the evidence report, your statement and your badge.</p><p>Anyone can check your statement at <a href="${site}/v/${reportId}">${site.replace(/^https?:\/\//, "")}/v/${reportId}</a>.</p><p style="color:#5B6B78">Questions? Reply to this email.</p>`,
        })
        .catch((e) => notify.log?.(`report-ready mail failed for ${store.host}: ${e instanceof Error ? e.message : e}`));
    }
  }
}

export type VerifyStatus = "valid" | "draft" | "expired" | "withdrawn";
const STATEMENT_VALID_MS = 365 * 24 * 3600_000;

/** Public facts about a statement for nudgeaudit.in/v/<id>. Nothing private: no email, answers or findings. */
export async function verifyStatement(db: AccountDb, dataDir: string, reportId: string, now = new Date()) {
  if (!/^NA-\d{4}-[0-9A-F]{6}$/.test(reportId)) return null;
  const a = db.auditByReportId(reportId);
  if (!a) return null;
  let sum: StatementSummary | null = a.statement_json ? (JSON.parse(a.statement_json) as StatementSummary) : null;
  if (!sum) {
    const p = join(dataDir, "audits", a.id, "result.json");
    if (existsSync(p)) sum = statementSummary(JSON.parse(await readFile(p, "utf8")) as ScanResult, a.business_name);
  }
  const auditDate = sum?.auditDate ?? a.delivered_at!;
  const validUntil = new Date(new Date(auditDate).getTime() + STATEMENT_VALID_MS).toISOString();
  const status: VerifyStatus = a.withdrawn_at ? "withdrawn" : validUntil < now.toISOString() ? "expired" : sum?.draft ? "draft" : "valid";
  return {
    reportId,
    host: a.host,
    businessName: a.business_name,
    status,
    auditDate,
    validUntil,
    deliveredAt: a.delivered_at,
    kind: a.kind,
    scope: sum ? { pages: sum.pages, devices: sum.devices } : null,
    result: sum?.result ?? null,
    reviewed: sum?.reviewed ?? null,
    withdrawnAt: a.withdrawn_at,
  };
}

export async function statusBadge(db: AccountDb, dataDir: string, reportId: string): Promise<string | null> {
  const v = await verifyStatement(db, dataDir, reportId);
  if (!v) return null;
  const state: BadgeState | undefined = v.status === "expired" || v.status === "withdrawn" ? v.status : undefined;
  const sum: StatementSummary = { reportId, host: v.host, auditDate: v.auditDate, pages: "", devices: "", draft: v.status === "draft", result: "", reviewed: false };
  return renderStatusBadgeSvg(sum, state);
}

export const RETENTION = { freeScanDays: 90, ipDays: 30, paidMonths: 15 };

/**
 * Deletes what the privacy policy says we keep only for a while. Run daily (admin purge):
 * free scans after 90 days, IP addresses after 30 days, paid-audit files and answers
 * 15 months after the statement date, and expired sign-in links and sessions.
 */
export async function purgeExpired(db: AccountDb, dataDir: string, o: { now?: Date; dryRun?: boolean } = {}) {
  const now = o.now ?? new Date();
  const ago = (days: number) => new Date(now.getTime() - days * 24 * 3600_000).toISOString();
  const d = db.db;
  const hasScans = !!d.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'scans'").get();
  if (!hasScans) d.exec("CREATE TABLE IF NOT EXISTS scans (id TEXT PRIMARY KEY, url TEXT NOT NULL, host TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL, finished_at TEXT, result_json TEXT, error TEXT, client_ip TEXT)");
  const scans = d.prepare("SELECT id FROM scans WHERE created_at < ?").all(ago(RETENTION.freeScanDays)) as { id: string }[];
  const ips = (d.prepare("SELECT COUNT(*) n FROM scans WHERE client_ip IS NOT NULL AND created_at < ? AND created_at >= ?").get(ago(RETENTION.ipDays), ago(RETENTION.freeScanDays)) as { n: number }).n;
  const paidCutoff = new Date(now);
  paidCutoff.setUTCMonth(paidCutoff.getUTCMonth() - RETENTION.paidMonths);
  const paid = (d.prepare("SELECT id, statement_json, delivered_at FROM audits WHERE status = 'delivered' AND (questionnaire_json IS NOT NULL OR statement_json IS NOT NULL OR delivered_at IS NOT NULL)").all() as { id: string; statement_json: string | null; delivered_at: string }[]).filter((a) => {
    const date = a.statement_json ? (JSON.parse(a.statement_json) as StatementSummary).auditDate : a.delivered_at;
    return date < paidCutoff.toISOString() && existsSync(join(dataDir, "audits", a.id));
  });
  const summary = { freeScans: scans.length, ipAddresses: ips, paidAudits: paid.length };
  if (o.dryRun) return summary;
  for (const s of scans) await rm(join(dataDir, "scans", s.id), { recursive: true, force: true });
  if (scans.length) {
    const del = d.prepare("DELETE FROM scans WHERE id = ?");
    for (const s of scans) del.run(s.id);
  }
  d.prepare("UPDATE scans SET client_ip = NULL WHERE client_ip IS NOT NULL AND created_at < ?").run(ago(RETENTION.ipDays));
  for (const a of paid) {
    await rm(join(dataDir, "audits", a.id), { recursive: true, force: true });
    d.prepare("UPDATE audits SET questionnaire_json = NULL, test_login_enc = NULL WHERE id = ?").run(a.id);
    db.log(a.id, "files and answers deleted (retention)");
  }
  d.prepare("DELETE FROM login_links WHERE expires_at < ?").run(now.toISOString());
  d.prepare("DELETE FROM sessions WHERE expires_at < ?").run(now.toISOString());
  return summary;
}
