import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountDb, registerAccountRoutes, type StoreQuestionnaire } from "../src/accounts.js";
import type { Mail } from "../src/mailer.js";
import { ordersOverview, registerOrdersRoutes, resetAuthenticator } from "../src/orders.js";
import { Payments } from "../src/payments.js";
import { Plans } from "../src/plans.js";
import { base32, checkTotp, totpCode, totpStep } from "../src/totp.js";

const T0 = new Date("2027-01-04T06:00:00Z");
const HOUR = 3600_000;
const OWNER = "owner@example.in";
const later = (h: number) => new Date(T0.getTime() + h * HOUR);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T0 });
  vi.stubEnv("ACCOUNT_SECRET", "ab".repeat(32));
  vi.stubEnv("ADMIN_EMAILS", ` ${OWNER.toUpperCase()} `);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const newDb = () => new AccountDb(join(mkdtempSync(join(tmpdir(), "na-orders-")), "t.db"));
const answers = (over: Partial<StoreQuestionnaire> = {}): StoreQuestionnaire => ({
  signedBy: "Asha Rao, Director", sellsSubscriptions: false, offersFreeTrials: false, hasAutoRenewal: false, runsAds: false, checkoutAddsCharges: false, adLinks: [], confirmed: true, ...over,
});

describe("authenticator codes", () => {
  it("matches the RFC 6238 test values", () => {
    const secret = base32(Buffer.from("12345678901234567890"));
    expect(secret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    for (const [sec, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [20000000000, "353130"]] as const) expect(totpCode(secret, Math.floor(sec / 30))).toBe(code);
  });

  it("accepts a clock 30 seconds off, but not older codes, reused codes or junk", () => {
    const secret = base32(Buffer.from("12345678901234567890"));
    const now = totpStep(T0);
    expect(checkTotp(secret, totpCode(secret, now - 1), T0)).toBe(now - 1);
    expect(checkTotp(secret, totpCode(secret, now - 2), T0)).toBeNull();
    expect(checkTotp(secret, totpCode(secret, now), T0, now)).toBeNull();
    for (const bad of ["", "12345", "1234567", "abcdef"]) expect(checkTotp(secret, bad, T0)).toBeNull();
  });
});

async function server() {
  const db = newDb();
  const sent: Mail[] = [];
  const mailer = { send: async (m: Mail) => void sent.push(m) };
  const app = Fastify();
  registerAccountRoutes(app, { db, dataDir: tmpdir(), siteUrl: "https://nudgeaudit.in", mailer, clientIp: (r) => r.ip, log: () => undefined });
  registerOrdersRoutes(app, { db, mailer, siteUrl: "https://nudgeaudit.in", log: () => undefined });
  const signIn = (email: string) => db.redeemLoginLink(db.createLoginLink(email))!;
  const call = async (method: "GET" | "POST", path: string, session?: string, payload?: object) => {
    const r = await app.inject({ method, url: `/api/account/${path}`, headers: session ? { "x-session": session } : {}, ...(payload ? { payload } : {}) });
    return { code: r.statusCode, body: r.json() };
  };
  const setUp = async (session: string) => {
    const { body } = await call("POST", "orders/setup", session, {});
    const r = await call("POST", "orders/code", session, { code: totpCode(body.secret, totpStep(new Date())) });
    expect(r.code).toBe(200);
    return body.secret as string;
  };
  return { db, sent, signIn, call, setUp };
}

describe("who can open the orders page", () => {
  it("answers 'not found' to customers, on every route, and asks strangers to sign in", async () => {
    const t = await server();
    const customer = t.signIn("founder@brand.in");
    for (const [m, p] of [["GET", "orders"], ["POST", "orders/setup"], ["POST", "orders/code"]] as const) {
      expect((await t.call(m, p, customer, m === "POST" ? { code: "123456" } : undefined)).code).toBe(404);
      expect((await t.call(m, p, undefined, m === "POST" ? {} : undefined)).code).toBe(401);
      expect((await t.call(m, p, "made-up-session", m === "POST" ? {} : undefined)).code).toBe(401);
    }
    expect((await t.call("GET", "me", customer)).body).not.toHaveProperty("owner");
  });

  it("nobody can open it when ADMIN_EMAILS is empty", async () => {
    vi.stubEnv("ADMIN_EMAILS", "");
    const t = await server();
    expect((await t.call("GET", "orders", t.signIn(OWNER))).code).toBe(404);
  });

  it("the owner's email alone isn't enough: it needs the app, once per sign-in and every 12 hours", async () => {
    const t = await server();
    const s = t.signIn(OWNER);
    expect(await t.call("GET", "orders", s)).toEqual({ code: 403, body: { step: "setup" } });
    const secret = await t.setUp(s);
    expect((await t.call("GET", "orders", s)).code).toBe(200);
    expect(t.sent.map((m) => m.subject)).toEqual(["Authenticator app set up for your NudgeAudit orders page"]);

    const other = t.signIn(OWNER);
    expect(await t.call("GET", "orders", other)).toEqual({ code: 403, body: { step: "code" } });
    // The key is never shown or replaced once confirmed.
    expect((await t.call("POST", "orders/setup", other, {})).code).toBe(409);
    // A code that was already used doesn't open a second session.
    expect((await t.call("POST", "orders/code", other, { code: totpCode(secret, totpStep(new Date())) })).code).toBe(400);
    vi.setSystemTime(T0.getTime() + 60_000);
    expect((await t.call("POST", "orders/code", other, { code: totpCode(secret, totpStep(new Date())) })).code).toBe(200);
    expect((await t.call("GET", "orders", other)).code).toBe(200);

    vi.setSystemTime(later(12.1));
    expect((await t.call("GET", "orders", s)).body).toEqual({ step: "code" });
  });

  it("five wrong codes pause it for 15 minutes, even for the right code", async () => {
    const t = await server();
    const s = t.signIn(OWNER);
    const secret = await t.setUp(s);
    vi.setSystemTime(T0.getTime() + 60_000);
    const right = () => totpCode(secret, totpStep(new Date()));
    const wrong = right() === "000000" ? "111111" : "000000";
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await t.call("POST", "orders/code", s, { code: wrong })).code);
    expect(codes).toEqual([400, 400, 400, 400, 429]);
    expect((await t.call("POST", "orders/code", s, { code: right() })).code).toBe(429);
    vi.setSystemTime(T0.getTime() + 17 * 60_000);
    expect((await t.call("POST", "orders/code", s, { code: right() })).code).toBe(200);
  });

  it("a reset locks open pages and lets a new app be set up", async () => {
    const t = await server();
    const s = t.signIn(OWNER);
    await t.setUp(s);
    expect(resetAuthenticator(t.db, "nobody@example.in")).toBe(false);
    expect(resetAuthenticator(t.db, OWNER)).toBe(true);
    expect((await t.call("GET", "orders", s)).body).toEqual({ step: "setup" });
  });
});

describe("what the orders page shows", () => {
  function shop() {
    const db = newDb();
    const plans = new Plans(db);
    const keys = { keyId: "rzp_live_x", keySecret: "s", webhookSecret: "w" };
    let n = 0;
    const http = (async () => Response.json({ id: `order_${++n}`, amount: 589882, currency: "INR" })) as unknown as typeof fetch;
    const payments = new Payments(db, plans, keys, http);
    const order = (email: string, name = "Brand Pvt Ltd") => payments.createOrder("self_audit", { email, name, address: "12 Secret Street", stateCode: "29", gstin: null });
    const buy = async (email: string, name?: string) => {
      const o = await order(email, name);
      const r = payments.fulfil({ orderId: o.order_id, paymentId: `pay_${n}`, amount: o.amount, currency: "INR" }, "webhook");
      return r.row!;
    };
    const start = (email: string, host: string) => {
      const user = db.ensureUser(email);
      const s = db.addStore(user.id, host, null);
      db.markVerified(s.id, "email_domain");
      const r = plans.startAudit(user.id, s);
      if (!r.ok) throw new Error(r.error);
      return db.createAudit(s.id, r.kind, r.purchaseId);
    };
    return { db, plans, payments, order, buy, start, view: () => ordersOverview(db, new Date()) };
  }

  it("works before any payment or online checkout exists", () => {
    const v = ordersOverview(newDb());
    expect(v).toMatchObject({ received: 0, problems: [], due: [], waiting: [], orders: [], delivered: [], unfinished: [], noPlan: [] });
  });

  it("follows a paid order through the store's steps, then starts the 48 hours", async () => {
    const t = shop();
    await t.buy("founder@brand.in");
    const step = () => t.view().waiting.map((w) => w.step);
    expect(step()).toEqual(["Sign in and add the store"]);
    const user = t.db.ensureUser("founder@brand.in");
    const s = t.db.addStore(user.id, "brand.in", null);
    expect(step()).toEqual(["Prove they own the store"]);
    t.db.markVerified(s.id, "meta_tag");
    expect(step()).toEqual(["Start the audit"]);
    const audit = t.start("founder@brand.in", "brand.in");
    expect(step()).toEqual(["Answer the questionnaire"]);
    expect(t.view().due).toEqual([]);

    vi.setSystemTime(later(5));
    t.db.saveQuestionnaire(audit.id, answers());
    // Editing the answers later must not push the deadline back.
    vi.setSystemTime(later(30));
    t.db.saveQuestionnaire(audit.id, answers({ hasAutoRenewal: true }));
    const v = t.view();
    expect(v.waiting).toEqual([]);
    expect(v.due).toMatchObject([{ host: "brand.in", name: "Brand Pvt Ltd", plan: "Self-audit", dueAt: later(53).toISOString(), notes: ["The store hasn't shared a test login yet"] }]);

    vi.setSystemTime(later(60));
    t.db.markDelivered(audit.id, "NA-2027-ABCDEF");
    expect(t.view()).toMatchObject({ due: [], delivered: [{ host: "brand.in", late: true, statement: "NA-2027-ABCDEF" }] });
  });

  it("counts a re-scan from when the store asks for it, and sorts by deadline", async () => {
    const t = shop();
    await t.buy("a@a.in");
    await t.buy("b@b.in");
    const a = t.start("a@a.in", "a.in");
    t.db.saveQuestionnaire(a.id, answers());
    t.db.markDelivered(a.id, "NA-2027-AAAAAA");
    vi.setSystemTime(later(1));
    const b = t.start("b@b.in", "b.in");
    t.db.saveQuestionnaire(b.id, answers());
    vi.setSystemTime(later(2));
    t.start("a@a.in", "a.in");
    expect(t.view().due.map((d) => [d.host, d.kind, d.dueAt])).toEqual([
      ["b.in", "audit", later(49).toISOString()],
      ["a.in", "rescan", later(50).toISOString()],
    ]);
  });

  it("drops cancelled orders from the work and the money", async () => {
    const t = shop();
    const p = await t.buy("a@a.in");
    t.db.saveQuestionnaire(t.start("a@a.in", "a.in").id, answers());
    expect(t.view()).toMatchObject({ received: 589882, due: [{ host: "a.in" }] });
    t.plans.cancel(p.purchase_id!, "refunded");
    vi.setSystemTime(later(1));
    expect(t.view()).toMatchObject({ received: 0, due: [], waiting: [], problems: [], orders: [{ status: "cancelled" }] });
  });

  it("flags a missing or unsent invoice after ten minutes, and a wrong amount at once", async () => {
    const t = shop();
    const p = await t.buy("a@a.in");
    expect(t.view().problems).toEqual([]);
    vi.setSystemTime(later(1));
    expect(t.view().problems[0]!.title).toBe("No GST invoice for a@a.in");
    const inv = t.payments.assignInvoice(p);
    expect(t.view().problems[0]!.title).toMatch(/NA\/26-27\/0001 wasn't emailed/);
    t.payments.markInvoice(inv.number, { sent: true });
    expect(t.view().problems).toEqual([]);
    const o = await t.order("c@c.in");
    t.payments.fulfil({ orderId: o.order_id, paymentId: "pay_bad", amount: 100, currency: "INR" }, "webhook");
    expect(t.view().problems[0]).toMatchObject({ title: expect.stringMatching(/c@c\.in paid an amount/) });
    t.plans.grant(t.db.ensureUser("c@c.in").id, "self_audit", { paymentRef: "pay_bad" });
    expect(t.view().problems).toEqual([]);
  });

  it("lists people who never paid, plans added by hand, and no billing addresses", async () => {
    const t = shop();
    await t.order("looker@x.in", "Looker");
    t.db.addStore(t.db.ensureUser("free@y.in").id, "y.in", null);
    t.plans.grant(t.db.ensureUser("bank@z.in").id, "pro", { paymentRef: "UTR123" });
    await t.buy("a@a.in");
    const v = t.view();
    expect(v.unfinished.map((u) => u.email)).toEqual(["looker@x.in"]);
    expect(v.noPlan.map((s) => s.host)).toEqual(["y.in"]);
    expect(v.orders.find((o) => o.email === "bank@z.in")).toMatchObject({ amount: null, paymentRef: "UTR123", storeSlots: 3 });
    expect(JSON.stringify(v)).not.toContain("Secret Street");
  });
});
