import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { AccountDb } from "../src/accounts.js";
import type { Mail } from "../src/mailer.js";
import { amountPaise, checkoutSignature, parseBuyer, registerPaymentRoutes, webhookSignature } from "../src/payments.js";
import { Plans } from "../src/plans.js";

const cfg = { keyId: "rzp_test_abc", keySecret: "secret_key", webhookSecret: "hook_secret" };
const buyer = { email: "Founder@Brand.in", name: "Brand Pvt Ltd", address: "12 MG Road, Bengaluru", stateCode: "29", gstin: "", acceptTerms: true };

async function setup(capture: { status: string; amount?: number } = { status: "captured" }) {
  const dir = mkdtempSync(join(tmpdir(), "na-pay-"));
  const db = new AccountDb(join(dir, "t.db"));
  const mails: Mail[] = [];
  let n = 0;
  const http = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith("/v1/orders")) {
      const body = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ id: `order_TEST${++n}xyz`, amount: body.amount, currency: body.currency }), { status: 200 });
    }
    const m = u.match(/\/v1\/payments\/(pay_\w+)/);
    if (m) return new Response(JSON.stringify({ id: m[1], order_id: "order_TEST1xyz", amount: capture.amount ?? amountPaise("self_audit"), currency: "INR", status: capture.status }), { status: 200 });
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  const app = Fastify();
  registerPaymentRoutes(app, { db, dataDir: dir, siteUrl: "https://nudgeaudit.in", mailer: { send: async (m) => void mails.push(m) }, clientIp: () => "1.2.3.4", log: () => {}, config: cfg, http, alertEmail: "alerts@x.in" });
  await app.ready();
  const order = async () => (await app.inject({ method: "POST", url: "/api/pay/order", payload: { plan: "self_audit", ...buyer } })).json() as { orderId: string; amount: number; keyId: string };
  const webhook = (event: string, entity: Record<string, unknown>, secret = cfg.webhookSecret) => {
    const raw = JSON.stringify({ event, payload: { payment: { entity } } });
    return app.inject({ method: "POST", url: "/api/pay/webhook", headers: { "content-type": "application/json", "x-razorpay-signature": webhookSignature(raw, secret) }, payload: raw });
  };
  const plansFor = (email: string) => {
    const u = db.userByEmail(email);
    return u ? new Plans(db).activePurchases(u.id) : [];
  };
  return { app, db, mails, order, webhook, plansFor };
}

describe("razorpay payments", () => {
  it("charges price + 18% GST in paise", () => {
    expect(amountPaise("self_audit")).toBe(589882);
    expect(amountPaise("pro")).toBe(1769882);
    expect(() => amountPaise("partner")).toThrow();
  });

  it("checks the buyer's invoice details", () => {
    expect(parseBuyer({ ...buyer, email: "nope" })).toMatch(/email/);
    expect(parseBuyer({ ...buyer, stateCode: "99" })).toMatch(/state/);
    expect(parseBuyer({ ...buyer, gstin: "27AAKFI0764K1ZY" })).toMatch(/match your state/);
    expect(parseBuyer({ ...buyer, gstin: "29aakfi0764k1zy" })).toMatchObject({ gstin: "29AAKFI0764K1ZY", email: "founder@brand.in" });
  });

  it("creates an order with the server's price, refusing unknown plans and missing consent", async () => {
    const t = await setup();
    const o = await t.order();
    expect(o).toMatchObject({ orderId: "order_TEST1xyz", amount: 589882, keyId: "rzp_test_abc" });
    expect((await t.app.inject({ method: "POST", url: "/api/pay/order", payload: { ...buyer, plan: "partner" } })).statusCode).toBe(400);
    expect((await t.app.inject({ method: "POST", url: "/api/pay/order", payload: { ...buyer, plan: "self_audit", acceptTerms: false } })).statusCode).toBe(400);
  });

  it("grants the plan once from a signed webhook, and ignores repeats", async () => {
    const t = await setup();
    const o = await t.order();
    const entity = { id: "pay_ABC123", order_id: o.orderId, amount: 589882, currency: "INR", status: "captured" };
    expect((await t.webhook("payment.captured", entity)).json()).toMatchObject({ result: "granted" });
    expect((await t.webhook("order.paid", entity)).json()).toMatchObject({ result: "already_paid" });
    const p = t.plansFor("founder@brand.in");
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ plan: "self_audit", payment_ref: "pay_ABC123" });
    expect(t.mails.map((m) => m.to).sort()).toEqual(["alerts@x.in", "founder@brand.in"]);
  });

  it("rejects a webhook with a bad signature", async () => {
    const t = await setup();
    const o = await t.order();
    const r = await t.webhook("payment.captured", { id: "pay_ABC123", order_id: o.orderId, amount: 589882, currency: "INR", status: "captured" }, "wrong");
    expect(r.statusCode).toBe(400);
    expect(t.plansFor("founder@brand.in")).toHaveLength(0);
  });

  it("grants nothing when the amount differs", async () => {
    const t = await setup();
    const o = await t.order();
    expect((await t.webhook("payment.captured", { id: "pay_ABC123", order_id: o.orderId, amount: 100, currency: "INR", status: "captured" })).json()).toMatchObject({ result: "mismatch" });
    expect(t.plansFor("founder@brand.in")).toHaveLength(0);
  });

  it("checkout verify: needs a valid signature and a captured payment", async () => {
    const t = await setup();
    const o = await t.order();
    const body = { razorpay_order_id: o.orderId, razorpay_payment_id: "pay_ABC123", razorpay_signature: checkoutSignature(o.orderId, "pay_ABC123", cfg.keySecret) };
    expect((await t.app.inject({ method: "POST", url: "/api/pay/verify", payload: { ...body, razorpay_signature: "0".repeat(64) } })).statusCode).toBe(400);
    expect((await t.app.inject({ method: "POST", url: "/api/pay/verify", payload: body })).json()).toMatchObject({ status: "paid" });
    expect(t.plansFor("founder@brand.in")).toHaveLength(1);
    // The webhook arriving later changes nothing.
    expect((await t.webhook("order.paid", { id: "pay_ABC123", order_id: o.orderId, amount: 589882, currency: "INR", status: "captured" })).json()).toMatchObject({ result: "already_paid" });
    expect(t.plansFor("founder@brand.in")).toHaveLength(1);
  });

  it("checkout verify: an authorised but uncaptured payment waits for the webhook", async () => {
    const t = await setup({ status: "authorized" });
    const o = await t.order();
    const body = { razorpay_order_id: o.orderId, razorpay_payment_id: "pay_ABC123", razorpay_signature: checkoutSignature(o.orderId, "pay_ABC123", cfg.keySecret) };
    expect((await t.app.inject({ method: "POST", url: "/api/pay/verify", payload: body })).json()).toMatchObject({ status: "pending" });
    expect(t.plansFor("founder@brand.in")).toHaveLength(0);
  });

  it("is switched off without keys", async () => {
    const dir = mkdtempSync(join(tmpdir(), "na-pay-"));
    const app = Fastify();
    registerPaymentRoutes(app, { db: new AccountDb(join(dir, "t.db")), dataDir: dir, siteUrl: "x", mailer: { send: async () => {} }, clientIp: () => "", log: () => {}, config: null });
    expect((await app.inject({ method: "GET", url: "/api/pay/config" })).json()).toMatchObject({ enabled: false });
    expect((await app.inject({ method: "POST", url: "/api/pay/order", payload: {} })).statusCode).toBe(503);
  });
});
