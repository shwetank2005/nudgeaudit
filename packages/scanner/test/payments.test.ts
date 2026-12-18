import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { describe, expect, it, vi } from "vitest";
import { AccountDb } from "../src/accounts.js";
import type { Mail } from "../src/mailer.js";
import { amountPaise, checkoutSignature, financialYear, istDate, parseBuyer, Payments, registerPaymentRoutes, webhookSignature } from "../src/payments.js";
import { Plans } from "../src/plans.js";

const cfg = { keyId: "rzp_test_abc", keySecret: "secret_key", webhookSecret: "hook_secret" };
const buyer = { email: "Founder@Brand.in", name: "Brand Pvt Ltd", address: "12 MG Road, Bengaluru", stateCode: "29", gstin: "", acceptTerms: true };

async function setup(capture: { status: string; amount?: number } = { status: "captured" }, opts: { live?: boolean; pdfFails?: boolean } = {}) {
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
  const config = opts.live ? { ...cfg, keyId: "rzp_live_abc" } : cfg;
  const renderPdf = async (inv: { number: string }, file: string) => {
    if (opts.pdfFails) throw new Error("browser crashed");
    writeFileSync(file, `%PDF ${inv.number}`);
  };
  registerPaymentRoutes(app, { db, dataDir: dir, siteUrl: "https://nudgeaudit.in", mailer: { send: async (m) => void mails.push(m) }, clientIp: () => "1.2.3.4", log: () => {}, config, http, alertEmail: "alerts@x.in", renderPdf, testBuyers: "founder@brand.in, ops@x.in" });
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
    await vi.waitFor(() => expect(t.mails).toHaveLength(2));
    expect(t.mails.map((m) => m.to).sort()).toEqual(["alerts@x.in", "founder@brand.in"]);
    // Test keys: no invoice, and the receipt says so.
    expect(t.mails.every((m) => !m.attachments)).toBe(true);
    expect(t.mails.find((m) => m.to === "founder@brand.in")!.text).toMatch(/test-mode payment, so no GST invoice/);
    expect(new Payments(t.db, new Plans(t.db), cfg).invoices()).toHaveLength(0);
  });

  it("live keys: numbers invoices in sequence and attaches the PDF to the receipt and the alert", async () => {
    const t = await setup({ status: "captured" }, { live: true });
    for (const n of [1, 2]) {
      const o = await t.order();
      await t.webhook("payment.captured", { id: `pay_ABC12${n}`, order_id: o.orderId, amount: 589882, currency: "INR", status: "captured" });
      await t.webhook("order.paid", { id: `pay_ABC12${n}`, order_id: o.orderId, amount: 589882, currency: "INR", status: "captured" });
    }
    await vi.waitFor(() => expect(t.mails).toHaveLength(4));
    const fy = financialYear(istDate(new Date().toISOString()));
    const receipts = t.mails.filter((m) => m.to === "founder@brand.in");
    expect(receipts.map((m) => m.attachments?.[0]?.filename).sort()).toEqual([`NudgeAudit-invoice-NA-${fy}-0001.pdf`, `NudgeAudit-invoice-NA-${fy}-0002.pdf`]);
    expect(receipts[0]!.text).toMatch(new RegExp(`GST tax invoice NA/${fy}/000\\d from M/s Intellipath is attached`));
    expect(t.mails.filter((m) => m.to === "alerts@x.in").every((m) => m.attachments?.length === 1 && /emailed to the buyer/.test(m.text))).toBe(true);
    const inv = new Payments(t.db, new Plans(t.db), cfg).invoices();
    expect(inv.map((i) => i.number)).toEqual([`NA/${fy}/0002`, `NA/${fy}/0001`]);
    expect(inv.every((i) => i.sent_at && i.pdf_path)).toBe(true);
    const body = JSON.parse(inv[1]!.json);
    expect(body).toMatchObject({ buyer: { name: "Brand Pvt Ltd", stateCode: "29", state: "Karnataka" }, lines: [{ rate: 4999, sac: "998313" }], paymentRef: "pay_ABC121" });
  });

  it("live keys: if the PDF fails, the number is kept and the alert says how to retry", async () => {
    const t = await setup({ status: "captured" }, { live: true, pdfFails: true });
    const o = await t.order();
    await t.webhook("payment.captured", { id: "pay_ABC123", order_id: o.orderId, amount: 589882, currency: "INR", status: "captured" });
    await vi.waitFor(() => expect(t.mails).toHaveLength(2));
    expect(t.mails.find((m) => m.to === "founder@brand.in")!.text).toMatch(/follows by email within one working day/);
    expect(t.mails.find((m) => m.to === "alerts@x.in")!.text).toMatch(new RegExp(`NOT issued automatically: browser crashed[\\s\\S]*admin invoice ${o.orderId}`));
    const p = new Payments(t.db, new Plans(t.db), cfg);
    const first = p.invoiceByOrder(o.orderId)!;
    expect(first.sent_at).toBeNull();
    expect(p.assignInvoice(p.payment(o.orderId)!).number).toBe(first.number);
  });

  it("dates invoices in IST and splits financial years in April", () => {
    expect(istDate("2026-12-18T20:00:00Z")).toBe("2026-12-19");
    expect(financialYear("2026-12-19")).toBe("26-27");
    expect(financialYear("2027-03-31")).toBe("26-27");
    expect(financialYear("2027-04-01")).toBe("27-28");
  });

  it("test keys: only listed test buyers can place an order", async () => {
    const t = await setup();
    const r = await t.app.inject({ method: "POST", url: "/api/pay/order", payload: { plan: "self_audit", ...buyer, email: "stranger@shop.in" } });
    expect(r.statusCode).toBe(403);
    const live = await setup({ status: "captured" }, { live: true });
    expect((await live.app.inject({ method: "POST", url: "/api/pay/order", payload: { plan: "self_audit", ...buyer, email: "stranger@shop.in" } })).statusCode).toBe(200);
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
