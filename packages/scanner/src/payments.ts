/**
 * Online payment with Razorpay (Orders API + Standard Checkout).
 *
 * 1. The site asks for an order: we fix the amount here (plan price + 18% GST), never in the browser.
 * 2. The buyer pays in Razorpay's checkout window.
 * 3. The payment is confirmed in one of two ways, both signed with secrets only this server knows:
 *    - the checkout's signature, checked against the Razorpay API that the payment is captured;
 *    - Razorpay's webhook (order.paid / payment.captured), checked with the webhook secret.
 *    Whichever arrives first records the plan with Plans.grant (ref = Razorpay payment id).
 *    The other finds the order already paid and does nothing.
 * Nothing is granted for a payment whose amount or currency differs from the order we created.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AccountDb } from "./accounts.js";
import { DEFAULT_SAC, type InvoiceInput, SELLER, writeInvoicePdf } from "./invoice.js";
import type { Mail, Mailer } from "./mailer.js";
import { PLANS, type PlanId, Plans } from "./plans.js";

/** Plans sold online, with their yearly price before GST in rupees. */
export const ONLINE_PRICES: Partial<Record<PlanId, number>> = { self_audit: 4999, pro: 14999 };
export const GST_PERCENT = 18;

/** Amount to charge in paise: price + 18% GST. 4999 → 589882. */
export function amountPaise(plan: PlanId): number {
  const price = ONLINE_PRICES[plan];
  if (!price) throw new Error("This plan can't be bought online.");
  return price * (100 + GST_PERCENT);
}

/** Indian states and union territories with their GST state codes. */
export const GST_STATES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
  "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland",
  "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
  "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[a-z]{2,}$/i;
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}

export function razorpayConfigFromEnv(env = process.env): RazorpayConfig | null {
  const keyId = env.RAZORPAY_KEY_ID?.trim();
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET?.trim();
  return keyId && keySecret && webhookSecret ? { keyId, keySecret, webhookSecret } : null;
}

export interface Buyer {
  email: string;
  name: string;
  address: string;
  stateCode: string;
  gstin: string | null;
}

/** Calendar date in India (IST) for a timestamp: "2026-12-18T20:00:00Z" → "2026-12-19". */
export function istDate(iso: string): string {
  return new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10);
}

/** Indian financial year (April to March) of a date: "2026-12-19" → "26-27", "2027-03-31" → "26-27". */
export function financialYear(date: string): string {
  const [y, m] = date.split("-").map(Number) as [number, number];
  const start = m >= 4 ? y : y - 1;
  return `${String(start % 100).padStart(2, "0")}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** Invoice number: NA/26-27/0001 (13 characters; GST allows 16). */
export const invoiceNumber = (fy: string, seq: number) => `NA/${fy}/${String(seq).padStart(4, "0")}`;

/** Razorpay test-mode keys start with rzp_test_. Test payments get no GST invoice. */
export const isTestKey = (keyId: string) => keyId.startsWith("rzp_test_");

export interface InvoiceRow {
  number: string;
  fy: string;
  seq: number;
  order_id: string;
  date: string;
  json: string;
  pdf_path: string | null;
  sent_at: string | null;
  created_at: string;
}

export interface PaymentRow {
  order_id: string;
  plan: PlanId;
  amount: number;
  currency: string;
  email: string;
  buyer_json: string;
  status: "created" | "paid" | "mismatch";
  payment_id: string | null;
  purchase_id: string | null;
  confirmed_by: string | null;
  created_at: string;
  paid_at: string | null;
}

/** Checks and tidies what the buyer typed. Returns an error message, or the buyer. */
export function parseBuyer(b: Record<string, unknown>): Buyer | string {
  const s = (k: string, max: number) => String(b[k] ?? "").trim().replace(/\s+/g, " ").slice(0, max);
  const email = s("email", 200).toLowerCase();
  if (!EMAIL.test(email)) return "Enter a valid email address.";
  const name = s("name", 120);
  if (name.length < 2) return "Enter your business or full name, as it should appear on the invoice.";
  const address = s("address", 300);
  if (address.length < 8) return "Enter your billing address for the invoice.";
  const stateCode = s("stateCode", 2);
  if (!GST_STATES[stateCode]) return "Choose your state.";
  const gstin = s("gstin", 15).toUpperCase() || null;
  if (gstin && !GSTIN.test(gstin)) return "That GSTIN doesn't look right. It has 15 characters, like 29ABCDE1234F1Z5. Leave it empty if you don't have one.";
  if (gstin && gstin.slice(0, 2) !== stateCode) return "The first two digits of your GSTIN should match your state.";
  return { email, name, address, stateCode, gstin };
}

export const checkoutSignature = (orderId: string, paymentId: string, keySecret: string) =>
  createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");

export const webhookSignature = (rawBody: string, webhookSecret: string) => createHmac("sha256", webhookSecret).update(rawBody).digest("hex");

function safeEqualHex(a: string, b: string) {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

type Fetch = typeof fetch;

export class Payments {
  constructor(
    private readonly a: AccountDb,
    private readonly plans: Plans,
    private readonly cfg: RazorpayConfig,
    private readonly http: Fetch = fetch,
    private readonly clock: () => Date = () => new Date(),
  ) {
    a.db.exec(`CREATE TABLE IF NOT EXISTS payments (
      order_id TEXT PRIMARY KEY, plan TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL, email TEXT NOT NULL,
      buyer_json TEXT NOT NULL, status TEXT NOT NULL, payment_id TEXT, purchase_id TEXT, confirmed_by TEXT,
      created_at TEXT NOT NULL, paid_at TEXT)`);
    // One GST invoice per paid order, numbered without gaps within each financial year.
    a.db.exec(`CREATE TABLE IF NOT EXISTS invoices (
      number TEXT PRIMARY KEY, fy TEXT NOT NULL, seq INTEGER NOT NULL, order_id TEXT NOT NULL UNIQUE, date TEXT NOT NULL,
      json TEXT NOT NULL, pdf_path TEXT, sent_at TEXT, created_at TEXT NOT NULL, UNIQUE (fy, seq))`);
  }
  get keyId() {
    return this.cfg.keyId;
  }
  private get auth() {
    return "Basic " + Buffer.from(`${this.cfg.keyId}:${this.cfg.keySecret}`).toString("base64");
  }

  payment(orderId: string): PaymentRow | undefined {
    return this.a.db.prepare("SELECT * FROM payments WHERE order_id = ?").get(orderId) as PaymentRow | undefined;
  }

  /** Creates a Razorpay order for the plan and remembers who it is for. */
  async createOrder(plan: PlanId, buyer: Buyer): Promise<PaymentRow> {
    const amount = amountPaise(plan);
    const res = await this.http("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { authorization: this.auth, "content-type": "application/json" },
      body: JSON.stringify({ amount, currency: "INR", receipt: `na-${Date.now().toString(36)}`, notes: { plan, email: buyer.email } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Razorpay order failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
    const order = (await res.json()) as { id: string; amount: number; currency: string };
    if (order.amount !== amount || order.currency !== "INR") throw new Error("Razorpay returned an order for a different amount.");
    const row: PaymentRow = {
      order_id: order.id,
      plan,
      amount,
      currency: "INR",
      email: buyer.email,
      buyer_json: JSON.stringify(buyer),
      status: "created",
      payment_id: null,
      purchase_id: null,
      confirmed_by: null,
      created_at: this.clock().toISOString(),
      paid_at: null,
    };
    this.a.db
      .prepare("INSERT INTO payments (order_id, plan, amount, currency, email, buyer_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(row.order_id, plan, amount, row.currency, row.email, row.buyer_json, row.status, row.created_at);
    this.plans.log(null, `order ${order.id}: ${PLANS[plan].name} for ${buyer.email}, ${amount} paise`);
    return row;
  }

  /** Asks Razorpay for a payment's state. */
  async fetchPayment(paymentId: string): Promise<{ id: string; order_id: string; amount: number; currency: string; status: string }> {
    const res = await this.http(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { authorization: this.auth },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Razorpay payment lookup failed: ${res.status}`);
    return (await res.json()) as { id: string; order_id: string; amount: number; currency: string; status: string };
  }

  /**
   * Records a captured payment: grants the plan once. Safe to call again for the same order.
   * Returns what happened, for the caller to report.
   */
  fulfil(
    p: { orderId: string; paymentId: string; amount: number; currency: string },
    by: "checkout" | "webhook",
  ): { result: "granted"; row: PaymentRow } | { result: "already_paid" | "unknown_order" | "mismatch"; row?: PaymentRow } {
    const row = this.payment(p.orderId);
    if (!row) return { result: "unknown_order" };
    if (row.status === "paid") return { result: "already_paid", row };
    const db = this.a.db;
    if (p.amount !== row.amount || p.currency !== row.currency) {
      db.prepare("UPDATE payments SET status = 'mismatch', payment_id = ? WHERE order_id = ? AND status = 'created'").run(p.paymentId, p.orderId);
      this.plans.log(null, `order ${p.orderId}: payment ${p.paymentId} for ${p.amount} ${p.currency} does not match ${row.amount} ${row.currency}; nothing granted`);
      return { result: "mismatch", row: this.payment(p.orderId) };
    }
    db.exec("BEGIN IMMEDIATE");
    try {
      const claimed = db
        .prepare("UPDATE payments SET status = 'paid', payment_id = ?, confirmed_by = ?, paid_at = ? WHERE order_id = ? AND status = 'created'")
        .run(p.paymentId, by, this.clock().toISOString(), p.orderId);
      if (Number(claimed.changes) !== 1) {
        db.exec("ROLLBACK");
        return { result: "already_paid", row: this.payment(p.orderId) };
      }
      const user = this.a.ensureUser(row.email);
      const purchase = this.plans.grant(user.id, row.plan, { paymentRef: p.paymentId });
      db.prepare("UPDATE payments SET purchase_id = ? WHERE order_id = ?").run(purchase.id, p.orderId);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    return { result: "granted", row: this.payment(p.orderId)! };
  }

  /** GST invoice details for a paid order, before it has a number. Dated the day it was paid, in IST. */
  invoiceFor(row: PaymentRow): Omit<InvoiceInput, "number"> {
    const b = JSON.parse(row.buyer_json) as Buyer;
    return {
      date: istDate(row.paid_at ?? row.created_at),
      buyer: { name: b.name, address: [b.address], state: GST_STATES[b.stateCode] ?? "", stateCode: b.stateCode, ...(b.gstin ? { gstin: b.gstin } : {}), email: b.email },
      lines: [{ description: `${SELLER.brand} ${PLANS[row.plan].name}, one year`, sac: DEFAULT_SAC, qty: 1, rate: ONLINE_PRICES[row.plan]! }],
      paymentRef: row.payment_id ?? undefined,
    };
  }

  invoiceByOrder(orderId: string): InvoiceRow | undefined {
    return this.a.db.prepare("SELECT * FROM invoices WHERE order_id = ?").get(orderId) as InvoiceRow | undefined;
  }

  invoices(): InvoiceRow[] {
    return this.a.db.prepare("SELECT * FROM invoices ORDER BY fy DESC, seq DESC LIMIT 500").all() as unknown as InvoiceRow[];
  }

  /**
   * Gives a paid order its invoice number: the next in its financial year. Calling it again for the same order
   * returns the same number, so a retry never skips or reuses one.
   */
  assignInvoice(row: PaymentRow): InvoiceRow {
    if (row.status !== "paid") throw new Error(`Order ${row.order_id} is not paid.`);
    const found = this.invoiceByOrder(row.order_id);
    if (found) return found;
    const db = this.a.db;
    const base = this.invoiceFor(row);
    const fy = financialYear(base.date);
    db.exec("BEGIN IMMEDIATE");
    try {
      const again = this.invoiceByOrder(row.order_id);
      if (again) {
        db.exec("ROLLBACK");
        return again;
      }
      const { last } = db.prepare("SELECT COALESCE(MAX(seq), 0) AS last FROM invoices WHERE fy = ?").get(fy) as { last: number };
      const seq = Number(last) + 1;
      const number = invoiceNumber(fy, seq);
      const inv: InvoiceInput = { number, ...base };
      db.prepare("INSERT INTO invoices (number, fy, seq, order_id, date, json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        number,
        fy,
        seq,
        row.order_id,
        inv.date,
        JSON.stringify(inv),
        this.clock().toISOString(),
      );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    const inv = this.invoiceByOrder(row.order_id)!;
    this.plans.log(null, `invoice ${inv.number} for order ${row.order_id}`);
    return inv;
  }

  markInvoice(number: string, set: { pdfPath?: string; sent?: boolean }) {
    if (set.pdfPath) this.a.db.prepare("UPDATE invoices SET pdf_path = ? WHERE number = ?").run(set.pdfPath, number);
    if (set.sent) this.a.db.prepare("UPDATE invoices SET sent_at = ? WHERE number = ?").run(this.clock().toISOString(), number);
  }
}

/** Writes an invoice PDF; the server passes one that reuses its Playwright browser. */
export type RenderInvoicePdf = (inv: InvoiceInput, file: string) => Promise<void>;

/** Numbers the invoice for a paid order (once) and writes its PDF to DATA_DIR/invoices. */
export async function issueInvoice(payments: Payments, row: PaymentRow, dataDir: string, render: RenderInvoicePdf) {
  const rec = payments.assignInvoice(row);
  const inv = JSON.parse(rec.json) as InvoiceInput;
  const dir = join(dataDir, "invoices");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${rec.number.replace(/\//g, "-")}.pdf`);
  await render(inv, file);
  payments.markInvoice(rec.number, { pdfPath: file });
  return { inv, file, pdf: readFileSync(file), filename: `NudgeAudit-invoice-${rec.number.replace(/\//g, "-")}.pdf` };
}

/** The email that carries a GST invoice to the buyer. */
export function invoiceMail(inv: InvoiceInput, total: string, site: string) {
  return {
    subject: `GST invoice ${inv.number}: NudgeAudit`,
    text: [
      `Please find attached GST tax invoice ${inv.number} from ${SELLER.name} for ${total}.`,
      "",
      `Refunds and cancellation: ${site}/refund`,
      "Questions? Reply to this email.",
    ].join("\n"),
  };
}

export interface PaymentRouteOptions {
  db: AccountDb;
  dataDir: string;
  siteUrl: string;
  mailer: Mailer;
  clientIp: (req: FastifyRequest) => string;
  log: (msg: string) => void;
  /** Leave out to read RAZORPAY_* from the environment. Null turns online payment off. */
  config?: RazorpayConfig | null;
  http?: Fetch;
  alertEmail?: string;
  /** With test keys, only these emails may buy (comma-separated RAZORPAY_TEST_BUYERS by default). */
  testBuyers?: string;
  /** Leave out to launch Playwright's Chromium for each invoice. */
  renderPdf?: RenderInvoicePdf;
}

async function defaultRenderPdf(inv: InvoiceInput, file: string) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ args: ["--disable-dev-shm-usage", "--no-sandbox"] });
  try {
    await writeInvoicePdf(inv, file, browser);
  } finally {
    await browser.close();
  }
}

const inr = (paise: number) => "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function registerPaymentRoutes(app: FastifyInstance, o: PaymentRouteOptions) {
  const cfg = o.config === undefined ? razorpayConfigFromEnv() : o.config;
  const site = o.siteUrl.replace(/\/$/, "");
  const alertTo = o.alertEmail ?? process.env.ALERT_EMAIL ?? "hello@nudgeaudit.in";
  const mail = (to: string, subject: string, text: string, attachments?: Mail["attachments"]): Promise<boolean> =>
    o.mailer
      .send({ to, subject, text, html: textHtml(text), ...(attachments ? { attachments } : {}) })
      .then(() => true)
      .catch((e) => {
        o.log(`payment mail failed: ${e instanceof Error ? e.message : e}`);
        return false;
      });

  app.get("/api/pay/config", async () => ({ enabled: !!cfg, plans: Object.fromEntries(Object.keys(ONLINE_PRICES).map((p) => [p, amountPaise(p as PlanId)])) }));
  if (!cfg) {
    const off = async (_req: FastifyRequest, reply: import("fastify").FastifyReply) => reply.code(503).send({ error: "Online payment isn't available yet. Please book by email." });
    app.post("/api/pay/order", off);
    app.post("/api/pay/verify", off);
    app.post("/api/pay/webhook", off);
    return;
  }
  const payments = new Payments(o.db, new Plans(o.db), cfg, o.http ?? fetch);

  const testMode = isTestKey(cfg.keyId);
  const testBuyers = new Set(
    (o.testBuyers ?? process.env.RAZORPAY_TEST_BUYERS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
  const renderPdf = o.renderPdf ?? defaultRenderPdf;

  // After a plan is granted: GST invoice (live keys only), the buyer's receipt with the invoice attached, and an alert.
  const afterGrant = async (row: PaymentRow) => {
    const b = JSON.parse(row.buyer_json) as Buyer;
    let invoice: Awaited<ReturnType<typeof issueInvoice>> | null = null;
    let invoiceError = "";
    if (!testMode) {
      try {
        invoice = await issueInvoice(payments, row, o.dataDir, renderPdf);
      } catch (e) {
        invoiceError = e instanceof Error ? e.message : String(e);
        o.log(`invoice for ${row.order_id} not issued: ${invoiceError}`);
      }
    }
    const attach = invoice ? [{ filename: invoice.filename, content: invoice.pdf }] : undefined;
    const sent = await mail(
      row.email,
      `Payment received: NudgeAudit ${PLANS[row.plan].name}`,
      [
        `Thank you. We've received ${inr(row.amount)} (including 18% GST) for NudgeAudit ${PLANS[row.plan].name}, valid for one year.`,
        `Payment reference: ${row.payment_id}`,
        "",
        "Next steps:",
        `1. Sign in at ${site}/login with this email address (${row.email}).`,
        "2. Add your store and prove you own it.",
        "3. Answer the short questionnaire. Your audit starts then, and we deliver within 48 hours.",
        "",
        invoice
          ? `Your GST tax invoice ${invoice.inv.number} from ${SELLER.name} is attached.`
          : testMode
            ? "This was a Razorpay test-mode payment, so no GST invoice is issued."
            : `Your GST tax invoice from ${SELLER.name} follows by email within one working day.`,
        `Refunds and cancellation: ${site}/refund`,
        "Questions? Reply to this email.",
      ].join("\n"),
      attach,
    );
    if (invoice && sent) payments.markInvoice(invoice.inv.number, { sent: true });
    const invoiceLines = invoice
      ? [`GST invoice ${invoice.inv.number} issued (attached)${sent ? " and emailed to the buyer" : ", but the buyer's email FAILED to send"}.`, `  PDF on the server: ${invoice.file}`]
      : testMode
        ? [
            "Test-mode payment (rzp_test key): no GST invoice issued, no invoice number used.",
            `  To remove the test plan: node dist/cli.js admin cancel ${row.purchase_id} --reason "Razorpay test payment"`,
          ]
        : [
            `GST invoice NOT issued automatically: ${invoiceError}`,
            `  Fix, then retry (same number is kept): node dist/cli.js admin invoice ${row.order_id}`,
          ];
    if (invoice && !sent) invoiceLines.push(`  Re-send: node dist/cli.js admin invoice ${row.order_id}`);
    await mail(
      alertTo,
      `[NudgeAudit] Paid: ${PLANS[row.plan].name} by ${row.email}`,
      [
        `${inr(row.amount)} paid by ${row.email} (${b.name}${b.gstin ? `, GSTIN ${b.gstin}` : ""}).`,
        `Order ${row.order_id}, payment ${row.payment_id}, confirmed by ${row.confirmed_by}. Plan granted, purchase ${row.purchase_id}.`,
        "",
        ...invoiceLines,
      ].join("\n"),
      attach,
    );
  };
  const report = (r: ReturnType<Payments["fulfil"]>) => {
    if (r.result === "granted") void afterGrant(r.row).catch((e) => o.log(`after-payment steps failed for ${r.row.order_id}: ${e instanceof Error ? e.message : e}`));
    if (r.result === "mismatch" && r.row)
      void mail(alertTo, "[NudgeAudit] Payment amount mismatch", `Order ${r.row.order_id} (${r.row.email}): payment ${r.row.payment_id} does not match the order amount. Nothing was granted. Check the Razorpay dashboard.`);
  };

  app.post<{ Body: Record<string, unknown> }>(
    "/api/pay/order",
    { config: { rateLimit: { max: 10, timeWindow: "1 hour", keyGenerator: o.clientIp } } },
    async (req, reply) => {
      const plan = String(req.body?.plan ?? "") as PlanId;
      if (!ONLINE_PRICES[plan]) return reply.code(400).send({ error: "Choose a plan." });
      if (req.body?.acceptTerms !== true) return reply.code(400).send({ error: "Please accept the terms and refund policy." });
      const buyer = parseBuyer(req.body ?? {});
      if (typeof buyer === "string") return reply.code(400).send({ error: buyer });
      // Test keys accept public test cards, so a test payment must never give a real plan to anyone else.
      if (testMode && !testBuyers.has(buyer.email)) return reply.code(403).send({ error: "Online payment isn't open yet. Please book by email." });
      try {
        const row = await payments.createOrder(plan, buyer);
        return { orderId: row.order_id, keyId: payments.keyId, amount: row.amount, currency: row.currency, plan, planName: PLANS[plan].name, email: buyer.email, name: buyer.name };
      } catch (e) {
        o.log(e instanceof Error ? e.message : String(e));
        return reply.code(502).send({ error: "We couldn't start the payment. Please try again in a minute." });
      }
    },
  );

  // Called by the browser after Razorpay's checkout succeeds.
  app.post<{ Body: { razorpay_order_id?: string; razorpay_payment_id?: string; razorpay_signature?: string } }>(
    "/api/pay/verify",
    { config: { rateLimit: { max: 30, timeWindow: "1 hour", keyGenerator: o.clientIp } } },
    async (req, reply) => {
      const orderId = String(req.body?.razorpay_order_id ?? "");
      const paymentId = String(req.body?.razorpay_payment_id ?? "");
      const sig = String(req.body?.razorpay_signature ?? "");
      if (!/^order_\w{6,40}$/.test(orderId) || !/^pay_\w{6,40}$/.test(paymentId) || !/^[0-9a-f]{64}$/.test(sig)) return reply.code(400).send({ error: "Invalid payment details." });
      if (!safeEqualHex(checkoutSignature(orderId, paymentId, cfg.keySecret), sig)) return reply.code(400).send({ error: "We couldn't verify this payment." });
      const row = payments.payment(orderId);
      if (!row) return reply.code(404).send({ error: "Unknown order." });
      if (row.status === "paid") return { status: "paid", email: row.email, plan: PLANS[row.plan].name };
      let p;
      try {
        p = await payments.fetchPayment(paymentId);
      } catch (e) {
        o.log(e instanceof Error ? e.message : String(e));
        return { status: "pending", email: row.email };
      }
      if (p.order_id !== orderId) return reply.code(400).send({ error: "We couldn't verify this payment." });
      if (p.status !== "captured") return { status: "pending", email: row.email };
      const r = payments.fulfil({ orderId, paymentId, amount: p.amount, currency: p.currency }, "checkout");
      report(r);
      if (r.result === "mismatch") return reply.code(409).send({ error: "This payment doesn't match the order. We've been alerted and will contact you." });
      return { status: "paid", email: row.email, plan: PLANS[row.plan].name };
    },
  );

  // Razorpay's webhook, forwarded by the web app with the raw body so the signature can be checked.
  app.register(async (sub) => {
    sub.addContentTypeParser("application/json", { parseAs: "string", bodyLimit: 256 * 1024 }, (_req, body, done) => done(null, body));
    sub.post("/api/pay/webhook", { bodyLimit: 256 * 1024 }, async (req, reply) => {
      const raw = typeof req.body === "string" ? req.body : "";
      const sig = req.headers["x-razorpay-signature"];
      if (typeof sig !== "string" || !safeEqualHex(webhookSignature(raw, cfg.webhookSecret), sig)) {
        o.log("razorpay webhook: bad signature");
        return reply.code(400).send({ error: "bad signature" });
      }
      let ev: { event?: string; payload?: { payment?: { entity?: { id: string; order_id: string; amount: number; currency: string; status: string } } } };
      try {
        ev = JSON.parse(raw);
      } catch {
        return reply.code(400).send({ error: "bad json" });
      }
      const pay = ev.payload?.payment?.entity;
      if ((ev.event === "order.paid" || ev.event === "payment.captured") && pay?.order_id && pay.status === "captured") {
        const r = payments.fulfil({ orderId: pay.order_id, paymentId: pay.id, amount: pay.amount, currency: pay.currency }, "webhook");
        report(r);
        if (r.result === "unknown_order") o.log(`razorpay webhook: ${ev.event} for unknown order ${pay.order_id}`);
        return { ok: true, result: r.result };
      }
      return { ok: true, ignored: ev.event ?? "unknown" };
    });
  });
}

export function textHtml(text: string) {
  return `<pre style="font:14px/1.5 ui-sans-serif,system-ui,sans-serif;white-space:pre-wrap">${text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!)}</pre>`;
}
