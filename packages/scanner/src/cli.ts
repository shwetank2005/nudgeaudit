#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Command } from "commander";
import { chromium } from "playwright";
import { readStoreList, runBatch, storeDirName, writeReports } from "./batch.js";
import { CHECK_BY_ID } from "./catalogue.js";
import { AccountDb, deliverAudit, purgeExpired, readTestLogin, verifyStatement } from "./accounts.js";
import { createMailer } from "./mailer.js";
import { applyManualChecks, type ManualInput } from "./manual.js";
import { resetAuthenticator } from "./orders.js";
import { type PlanId, PLANS, Plans } from "./plans.js";
import { invoiceMail, issueInvoice, Payments, type PaymentRow, textHtml } from "./payments.js";
import { runQuarterly } from "./quarterly.js";
import { type InvoiceInput, invoiceTotals, writeInvoicePdf } from "./invoice.js";
import { reportId } from "./report.js";
import { writeAuditFiles } from "./report.js";
import { scanStore } from "./scan.js";
import { startServer } from "./server.js";
import type { ScanMode, ScanResult } from "./types.js";

const program = new Command().name("nudgeaudit").description("Dark-pattern scanner for public store pages");
const BOT_INFO_URL = process.env.BOT_INFO_URL;

program
  .command("scan")
  .argument("<url>", "store URL, e.g. brand.in")
  .option("-m, --mode <mode>", "quick (home + product, desktop) or full (all pages, desktop + mobile)", "full")
  .option("-o, --out <dir>", "output directory", "")
  .option("--headed", "show the browser")
  .action(async (url: string, o: { mode: ScanMode; out: string; headed?: boolean }) => {
    const out = resolve(o.out || join("results", "single", storeDirName(url)));
    const browser = await chromium.launch({ headless: !o.headed });
    try {
      const r = await scanStore(url, { mode: o.mode, outDir: out, browser, botInfoUrl: BOT_INFO_URL, log: (m) => console.error(m) });
      if (r.error) console.log(`\nError: ${r.error}`);
      console.log(`\n${r.host}  score ${r.score}/100 (${r.band})  ${Math.round(r.durationMs / 1000)}s  platform ${r.platform}`);
      for (const c of r.checks) console.log(`  ${c.status.padEnd(11)} ${c.name}${c.note ? `  (${c.note})` : ""}`);
      console.log(`\nFindings (${r.findings.length}):`);
      for (const f of r.findings) console.log(`  [${f.severity}] ${CHECK_BY_ID[f.check].name}: ${f.title}\n      "${f.evidence}"  ${f.screenshot ?? ""}`);
      console.log(`\nWrote ${join(out, "result.json")}`);
    } finally {
      await browser.close();
    }
  });

program
  .command("audit")
  .argument("<url>", "store URL, e.g. brand.in")
  .description("full scan, then write report.pdf, certificate.pdf and badge.svg")
  .option("-o, --out <dir>", "output directory", "")
  .option("--business <name>", "legal name of the business, shown on the report and statement")
  .option("--reviewed-by <name>", "person who reviewed the findings")
  .option("--sweep <n>", "product pages to open across the catalogue (0 = off)", "100")
  .action(async (url: string, o: { out: string; business?: string; reviewedBy?: string; sweep: string }) => {
    const out = resolve(o.out || join("results", "audits", storeDirName(url)));
    const browser = await chromium.launch();
    try {
      const r = await scanStore(url, { mode: "full", outDir: out, browser, botInfoUrl: BOT_INFO_URL, sweep: Number(o.sweep) || 0, log: (m) => console.error(m) });
      if (r.error) {
        console.log(`\nScan error: ${r.error}\nNo report written: an incomplete scan must not produce a report or statement.`);
        process.exitCode = 1;
        return;
      }
      console.log(`\n${r.host}  score ${r.score}/100 (${r.band})  fix ${r.counts.fix}, review ${r.counts.review}, pass ${r.counts.pass}`);
      const f = await writeAuditFiles(r, out, browser, { businessName: o.business, reviewedBy: o.reviewedBy, siteUrl: process.env.SITE_URL });
      console.log(`Report ${f.reportId}\n  ${f.reportPdf}\n  ${f.certificatePdf}\n  ${f.badgeSvg}`);
    } finally {
      await browser.close();
    }
  });

program
  .command("pdf")
  .argument("<dir>", "a scan output directory containing result.json")
  .description("rebuild report.pdf, certificate.pdf and badge.svg from an existing scan")
  .option("--business <name>", "legal name of the business")
  .option("--reviewed-by <name>", "person who reviewed the findings")
  .option("--manual <file>", "store questionnaire and reviewer tests (JSON, see docs/paid-audit-manual-checks.md)")
  .option("--sample", "mark every page SAMPLE DATA (for the website's sample report)")
  .action(async (dir: string, o: { business?: string; reviewedBy?: string; manual?: string; sample?: boolean }) => {
    const out = resolve(dir);
    let r = JSON.parse(await readFile(join(out, "result.json"), "utf8")) as ScanResult;
    if (o.manual) {
      const input = JSON.parse(await readFile(resolve(o.manual), "utf8")) as ManualInput;
      const m = await applyManualChecks(r, input, out);
      r = m.result;
      for (const x of m.rejected) console.log(`Ignored: ${x}`);
      console.log(`After manual checks: score ${r.score}/100, fix ${r.counts.fix}, review ${r.counts.review}, pass ${r.counts.pass}, not checked ${r.counts.not_checked}`);
    }
    const browser = await chromium.launch();
    try {
      const f = await writeAuditFiles(r, out, browser, { businessName: o.business, reviewedBy: o.reviewedBy, siteUrl: process.env.SITE_URL, sample: o.sample });
      console.log(`Report ${f.reportId}\n  ${f.reportPdf}\n  ${f.certificatePdf}\n  ${f.badgeSvg}`);
    } finally {
      await browser.close();
    }
  });

program
  .command("batch")
  .argument("<csv>", "CSV with a url (or website/domain) column; brand and priority columns are used if present")
  .option("-o, --out <dir>", "output directory (re-run with the same dir to resume)", "")
  .option("-c, --concurrency <n>", "stores scanned in parallel", "10")
  .option("-m, --mode <mode>", "quick or full", "full")
  .option("-t, --timeout <sec>", "per-store time limit", "300")
  .option("-n, --limit <n>", "only the first n stores (after sorting by priority)")
  .option("--retry-failed", "re-scan stores whose last result was an error")
  .action(async (csv: string, o: { out: string; concurrency: string; mode: ScanMode; timeout: string; limit?: string; retryFailed?: boolean }) => {
    let stores = readStoreList(await readFile(csv, "utf8"));
    if (o.limit) stores = stores.slice(0, Number(o.limit));
    const out = resolve(o.out || join("results", `batch-${new Date().toISOString().slice(0, 10)}`));
    console.log(`Scanning ${stores.length} stores, ${o.concurrency} at a time, into ${out}`);
    await runBatch({
      stores,
      outRoot: out,
      concurrency: Number(o.concurrency),
      mode: o.mode,
      timeoutMs: Number(o.timeout) * 1000,
      retryFailed: !!o.retryFailed,
      botInfoUrl: BOT_INFO_URL,
    });
  });

program
  .command("report")
  .argument("<dir>", "batch output directory")
  .description("rebuild summary.csv and review.html from results on disk")
  .action(async (dir: string) => {
    await writeReports(resolve(dir));
    console.log(`Wrote ${join(dir, "summary.csv")} and ${join(dir, "review.html")}`);
  });

program
  .command("serve")
  .description("run the free-scan API")
  .option("-p, --port <port>", "port", process.env.PORT ?? "8787")
  .action(async (o: { port: string }) => {
    if (!process.env.SCANNER_API_KEY) console.warn("SCANNER_API_KEY is not set: the API is open to anyone who can reach it.");
    await startServer({
      port: Number(o.port),
      host: process.env.HOST ?? "0.0.0.0",
      dataDir: resolve(process.env.DATA_DIR ?? "data"),
      concurrency: Number(process.env.SCAN_CONCURRENCY ?? 3),
      apiKey: process.env.SCANNER_API_KEY,
      corsOrigins: (process.env.CORS_ORIGINS ?? "").split(",").filter(Boolean),
      botInfoUrl: BOT_INFO_URL,
      reuseMs: Number(process.env.REUSE_HOURS ?? 24) * 3600_000,
      scanTimeoutMs: Number(process.env.SCAN_TIMEOUT_SEC ?? 150) * 1000,
      maxQueue: Number(process.env.SCAN_MAX_QUEUE ?? 25),
      siteUrl: process.env.SITE_URL ?? "http://localhost:3000",
    });
  });

program
  .command("invoice")
  .argument("<json>", "invoice details (see examples/invoice.example.json)")
  .option("-o, --out <file>", "PDF path", "invoice.pdf")
  .description("write a GST tax invoice PDF for M/s Intellipath (NudgeAudit)")
  .action(async (file: string, o: { out: string }) => {
    const inv = JSON.parse(await readFile(resolve(file), "utf8")) as InvoiceInput;
    const browser = await chromium.launch();
    try {
      await writeInvoicePdf(inv, resolve(o.out), browser);
      const t = invoiceTotals(inv);
      console.log(`Invoice ${inv.number}: taxable ${t.taxable}, ${t.intraState ? `CGST ${t.cgst} + SGST ${t.sgst}` : `IGST ${t.igst}`}, total ${t.total}\n  ${resolve(o.out)}`);
    } finally {
      await browser.close();
    }
  });

const admin = program.command("admin").description("reviewer tools for paid audits (run on the server)");
const accountDb = () => new AccountDb(join(resolve(process.env.DATA_DIR ?? "data"), "nudgeaudit.db"));

admin
  .command("audits")
  .description("list audits")
  .action(() => {
    for (const a of accountDb().allAudits())
      console.log(`${a.id}  ${a.status.padEnd(13)} ${a.host.padEnd(28)} ${a.email.padEnd(30)} questionnaire:${a.questionnaire_at ? "yes" : "no"} test-login:${a.test_login_enc ? "yes" : "no"}`);
  });

admin
  .command("manual-json")
  .argument("<auditId>")
  .option("--reviewer <name>", "your name", "Reviewer")
  .description("print the store's questionnaire as a manual-checks.json starting point")
  .action((id: string, o: { reviewer: string }) => {
    const a = accountDb().auditById(id);
    if (!a?.questionnaire_json) throw new Error("No questionnaire for that audit yet.");
    console.log(JSON.stringify({ reviewer: o.reviewer, questionnaire: JSON.parse(a.questionnaire_json), checks: {} }, null, 2));
  });

admin
  .command("test-login")
  .argument("<auditId>")
  .description("show the store's test login (access is logged)")
  .action((id: string) => {
    const t = readTestLogin(accountDb(), id);
    if (!t) throw new Error("No test login stored (or ACCOUNT_SECRET is not set).");
    console.log(JSON.stringify(t, null, 2));
  });

admin
  .command("deliver")
  .argument("<auditId>")
  .argument("<scanDir>", "folder with result.json, report.pdf, certificate.pdf, badge.svg")
  .option("--no-email", "don't email the store owner that the report is ready")
  .description("publish the files to the store's account, wipe its test login and email the owner")
  .action(async (id: string, dir: string, o: { email: boolean }) => {
    const db = accountDb();
    const r = JSON.parse(await readFile(join(resolve(dir), "result.json"), "utf8")) as ScanResult;
    const notify = o.email ? { mailer: createMailer((m) => console.error(m)), siteUrl: process.env.SITE_URL ?? "https://nudgeaudit.in", log: (m: string) => console.error(m) } : undefined;
    await deliverAudit(db, resolve(process.env.DATA_DIR ?? "data"), id, resolve(dir), reportId(r), notify);
    console.log(`Delivered ${id} (statement ${reportId(r)}); test login wiped.${notify ? " Owner emailed." : ""}`);
  });

admin
  .command("withdraw")
  .argument("<statementId>", "e.g. NA-2026-1A2B3C")
  .requiredOption("--reason <text>", "why (kept in the audit log, not shown publicly)")
  .description("mark a statement as withdrawn: its verify page and live badge say so")
  .action((id: string, o: { reason: string }) => {
    if (!accountDb().withdraw(id, o.reason)) throw new Error(`No delivered statement ${id}`);
    console.log(`Withdrawn ${id}.`);
  });

admin
  .command("verify")
  .argument("<statementId>")
  .description("show what the public verify page says for a statement")
  .action(async (id: string) => {
    const v = await verifyStatement(accountDb(), resolve(process.env.DATA_DIR ?? "data"), id);
    console.log(v ? JSON.stringify(v, null, 2) : "Not found.");
  });

admin
  .command("purge")
  .option("--dry-run", "only count what would be deleted")
  .description("delete data past the privacy policy's limits (run daily from cron)")
  .action(async (o: { dryRun?: boolean }) => {
    const s = await purgeExpired(accountDb(), resolve(process.env.DATA_DIR ?? "data"), { dryRun: o.dryRun });
    console.log(`${new Date().toISOString()} ${o.dryRun ? "would delete" : "deleted"}: ${s.freeScans} free scan(s) older than 90 days, IP address on ${s.ipAddresses} scan(s) older than 30 days, files of ${s.paidAudits} paid audit(s) older than 15 months; expired sign-in links and sessions.`);
  });

admin
  .command("grant")
  .argument("<email>", "the store owner's sign-in email")
  .argument("<plan>", "self_audit, pro or partner")
  .requiredOption("--ref <paymentRef>", "payment reference (Razorpay id, UTR or invoice number)")
  .option("--credits <n>", "partner packs: number of audits", "10")
  .description("record a payment: the account can start audits within the plan's limits for a year")
  .action((email: string, plan: string, o: { ref: string; credits: string }) => {
    if (!(plan in PLANS)) throw new Error(`Plan must be one of: ${Object.keys(PLANS).join(", ")}`);
    const db = accountDb();
    const user = db.ensureUser(email);
    const p = new Plans(db).grant(user.id, plan as PlanId, { paymentRef: o.ref, credits: Number(o.credits) });
    console.log(`Recorded ${PLANS[p.plan].name} for ${user.email}: ${p.store_slots} store slot(s), ${p.rescans_per_store} re-scan(s) per store, until ${p.ends_at.slice(0, 10)}. Purchase ${p.id}`);
  });

admin
  .command("payments")
  .description("list online (Razorpay) orders and payments, newest first")
  .action(() => {
    const db = accountDb();
    const has = db.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'payments'").get();
    if (!has) return console.log("No online payments yet.");
    const rows = db.db.prepare("SELECT * FROM payments ORDER BY created_at DESC LIMIT 200").all() as unknown as PaymentRow[];
    for (const r of rows)
      console.log(`${r.created_at.slice(0, 16)}  ${r.status.padEnd(8)} ${r.plan.padEnd(10)} ${(r.amount / 100).toFixed(2).padStart(10)}  ${r.email.padEnd(30)} ${r.order_id}  ${r.payment_id ?? ""}`);
  });

admin
  .command("invoices")
  .description("list GST invoices issued for online payments, newest first")
  .action(() => {
    const db = accountDb();
    const rows = new Payments(db, new Plans(db), { keyId: "", keySecret: "", webhookSecret: "" }).invoices();
    if (!rows.length) return console.log("No invoices yet.");
    for (const r of rows) {
      const inv = JSON.parse(r.json) as InvoiceInput;
      const t = invoiceTotals(inv);
      console.log(`${r.number}  ${r.date}  ${t.total.toFixed(2).padStart(10)}  ${inv.buyer.name.slice(0, 30).padEnd(30)} ${r.order_id}  ${r.sent_at ? "sent" : "NOT SENT"}`);
    }
  });

admin
  .command("invoice")
  .argument("<orderId>", "Razorpay order id of a paid order")
  .option("--no-email", "only write the PDF")
  .description("issue (or re-send) the GST invoice for a paid online order; keeps its number if it has one")
  .action(async (orderId: string, o: { email: boolean }) => {
    const db = accountDb();
    const payments = new Payments(db, new Plans(db), { keyId: "", keySecret: "", webhookSecret: "" });
    const row = payments.payment(orderId);
    if (!row || row.status !== "paid") throw new Error("No paid order with that id (see: admin payments).");
    const browser = await chromium.launch({ args: ["--disable-dev-shm-usage", "--no-sandbox"] });
    try {
      const out = await issueInvoice(payments, row, resolve(process.env.DATA_DIR ?? "data"), (inv, file) => writeInvoicePdf(inv, file, browser));
      console.log(`Invoice ${out.inv.number}: ${out.file}`);
      if (!o.email) return;
      const m = invoiceMail(out.inv, `₹${invoiceTotals(out.inv).total.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, (process.env.SITE_URL ?? "https://nudgeaudit.in").replace(/\/$/, ""));
      const mailer = createMailer(console.log);
      const attachments = [{ filename: out.filename, content: out.pdf }];
      await mailer.send({ to: row.email, subject: m.subject, text: m.text, html: textHtml(m.text), attachments });
      payments.markInvoice(out.inv.number, { sent: true });
      await mailer.send({ to: process.env.ALERT_EMAIL ?? "hello@nudgeaudit.in", subject: `[NudgeAudit] ${m.subject} sent to ${row.email}`, text: m.text, html: textHtml(m.text), attachments });
      console.log(`Emailed to ${row.email} and copied to hello@.`);
    } finally {
      await browser.close();
    }
  });

admin
  .command("plans")
  .argument("<email>")
  .description("show an account's plans, locked stores, usage and history")
  .action((email: string) => {
    const db = accountDb();
    const user = db.userByEmail(email);
    if (!user) throw new Error("No account with that email.");
    const plans = new Plans(db);
    for (const p of plans.allPurchases(user.id)) {
      const active = plans.activePurchases(user.id).some((x) => x.id === p.id);
      console.log(`\n${PLANS[p.plan].name}  ${active ? "ACTIVE" : p.cancelled_at ? "cancelled" : "ended"}  ${p.starts_at.slice(0, 10)} to ${p.ends_at.slice(0, 10)}  ref ${p.payment_ref ?? "-"}  (${p.id})`);
      const locks = plans.locks(p.id);
      console.log(`  stores ${locks.length} of ${p.store_slots}`);
      for (const l of locks) console.log(`  - ${l.host}  locked ${l.locked_at.slice(0, 10)}  re-scans left ${plans.rescansLeft(l.store_id, p)}  (store ${l.store_id})`);
    }
    console.log("\nHistory:");
    for (const h of plans.history(user.id)) console.log(`  ${h.at.slice(0, 16).replace("T", " ")}  ${h.event}`);
  });

admin
  .command("release")
  .argument("<storeId>")
  .requiredOption("--reason <text>", "why (logged), e.g. 'domain moved to brand.com'")
  .description("free a store's slot so another store can use it (logged)")
  .action((storeId: string, o: { reason: string }) => {
    new Plans(accountDb()).release(storeId, o.reason);
    console.log("Released.");
  });

admin
  .command("cancel")
  .argument("<purchaseId>")
  .requiredOption("--reason <text>", "why (logged), e.g. 'refunded'")
  .description("end a plan early, for example after a refund")
  .action((id: string, o: { reason: string }) => {
    new Plans(accountDb()).cancel(id, o.reason);
    console.log("Cancelled.");
  });

admin
  .command("reset-authenticator")
  .argument("<email>", "an address in ADMIN_EMAILS")
  .description("lost phone: the next visit to the orders page sets up a new authenticator app")
  .action((email: string) => {
    if (!resetAuthenticator(accountDb(), email)) throw new Error(`No authenticator app is set up for ${email}.`);
    console.log("Reset. Sign in and open /orders straight away to set up the new app.");
  });

admin
  .command("quarterly")
  .option("--dry-run", "only list the stores that are due")
  .description("run the automatic 3-monthly re-scans that are due (run daily from cron)")
  .action(async (o: { dryRun?: boolean }) => {
    const db = accountDb();
    const browser = o.dryRun ? null : await chromium.launch();
    try {
      const summary = await runQuarterly({
        db,
        plans: new Plans(db),
        dataDir: resolve(process.env.DATA_DIR ?? "data"),
        browser: browser!,
        mailer: createMailer((m) => console.error(m)),
        siteUrl: process.env.SITE_URL ?? "https://nudgeaudit.in",
        botInfoUrl: BOT_INFO_URL,
        log: (m) => console.error(m),
        dryRun: o.dryRun,
      });
      for (const s of summary) console.log(`${s.host}: ${s.result}`);
    } finally {
      await browser?.close();
    }
  });

program.parseAsync().catch((e) => {
  console.error(e);
  process.exit(1);
});
