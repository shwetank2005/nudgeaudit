import { randomUUID } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import { chromium, type Browser } from "playwright";
import { AccountDb, registerAccountRoutes } from "./accounts.js";
import { partialCoverage } from "./analyze.js";
import { CHECK_BY_ID } from "./catalogue.js";
import { Store, type ScanRow } from "./db.js";
import { isPublicHost, normalizeStoreUrl } from "./guard.js";
import { createMailer } from "./mailer.js";
import { writeInvoicePdf } from "./invoice.js";
import { registerOrdersRoutes } from "./orders.js";
import { registerPaymentRoutes } from "./payments.js";
import { scanStore } from "./scan.js";
import type { ScanResult } from "./types.js";

export interface ServerOptions {
  port: number;
  host: string;
  dataDir: string;
  /** Scans running at once for the free-scan API. */
  concurrency: number;
  /** Shared secret the web app sends in x-api-key. Required in production. */
  apiKey?: string;
  /** Origins allowed to call the API directly from a browser (normally none: the web app proxies). */
  corsOrigins: string[];
  botInfoUrl?: string;
  /** Reuse a finished scan of the same store for this long. */
  reuseMs: number;
  scanTimeoutMs: number;
  /** Scans waiting beyond this get a "try again in a few minutes" answer. Default 25. */
  maxQueue?: number;
  /** Public site address, used in sign-in links. */
  siteUrl: string;
}

const FREE_FINDINGS = 3;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[a-z]{2,}$/i;

/** What the API returns. Without an email only the top three findings are included. */
export function publicView(row: ScanRow, unlocked: boolean) {
  const base = { id: row.id, url: row.url, host: row.host, status: row.status, createdAt: row.created_at };
  if (row.status !== "done" && row.status !== "failed") return base;
  const r = row.result_json ? (JSON.parse(row.result_json) as ScanResult) : null;
  if (!r || r.error) return { ...base, status: "failed" as const, error: r?.error ?? row.error ?? "Scan failed" };
  const findings = unlocked ? r.findings : r.findings.slice(0, FREE_FINDINGS);
  return {
    ...base,
    unlocked,
    result: {
      host: r.host,
      finalUrl: r.finalUrl,
      platform: r.platform,
      finishedAt: r.finishedAt,
      durationMs: r.durationMs,
      mode: r.mode,
      score: r.score,
      band: r.band,
      partial: r.partial ?? partialCoverage(r) ?? null,
      counts: r.counts,
      checks: r.checks.map((c) => ({ ...c, description: CHECK_BY_ID[c.check].description, fix: CHECK_BY_ID[c.check].fix, kind: CHECK_BY_ID[c.check].kind })),
      totalFindings: r.findings.length,
      findings: findings.map((f) => ({
        ...f,
        checkName: CHECK_BY_ID[f.check].name,
        fix: CHECK_BY_ID[f.check].fix,
        screenshot: f.screenshot ? `/api/scans/${row.id}/${f.screenshot}` : null,
      })),
      pages: r.pages.map((p) => ({ kind: p.kind, viewport: p.viewport, ok: p.ok })),
    },
  };
}

type FullView = Extract<ReturnType<typeof publicView>, { result: unknown }>["result"];
const STATUS_WORD = { fix: "Fix", review: "Review", pass: "Pass", not_checked: "Not checked" } as const;
const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The free scan's full list, sent when someone enters their email to unlock it. */
export function fullListEmail(scanId: string, r: FullView, siteUrl: string) {
  const site = siteUrl.replace(/\/$/, "");
  const link = `${site}/scan?id=${encodeURIComponent(scanId)}`;
  const findings = r.findings.map((f, i) => `${i + 1}. [${f.severity === "fix" ? "Fix" : "Review"}] ${f.checkName}: ${f.title}\n   How to fix: ${f.fix}`);
  const checks = r.checks.map((c) => `- ${c.name}: ${STATUS_WORD[c.status]}`);
  const text = [
    `Your free NudgeAudit scan of ${r.host}: ${r.score}/100.`,
    "",
    r.findings.length ? `Findings (${r.findings.length}):` : "No findings on the pages we checked.",
    ...findings,
    "",
    "All checks:",
    ...checks,
    "",
    `Screenshots and details: ${link}`,
    "",
    "The free scan reads your home and product page on a laptop screen only. The paid self-audit covers collection and cart pages on desktop and mobile, with a person checking every finding.",
    "This is not legal advice. Questions? Reply to this email.",
  ].join("\n");
  const html = `<p>Your free NudgeAudit scan of <b>${escHtml(r.host)}</b>: <b>${r.score}/100</b>.</p>
${r.findings.length ? `<ol>${r.findings.map((f) => `<li><b>${f.severity === "fix" ? "Fix" : "Review"}: ${escHtml(f.checkName)}</b>: ${escHtml(f.title)}<br><span style="color:#33475b">How to fix: ${escHtml(f.fix)}</span></li>`).join("")}</ol>` : "<p>No findings on the pages we checked.</p>"}
<p><a href="${link}">See the screenshots and every check</a></p>
<p style="color:#5B6B78">The free scan reads your home and product page on a laptop screen only. The paid self-audit covers collection and cart pages on desktop and mobile, with a person checking every finding. This is not legal advice. Questions? Reply to this email.</p>`;
  return { subject: `Your NudgeAudit scan of ${r.host}: ${r.score}/100`, text, html };
}

export async function startServer(opts: ServerOptions) {
  const store = new Store(join(opts.dataDir, "nudgeaudit.db"));
  const scansDir = resolve(opts.dataDir, "scans");
  const app = Fastify({ logger: { level: "info" }, trustProxy: true, bodyLimit: 16 * 1024 });

  await app.register(cors, { origin: opts.corsOrigins.length ? opts.corsOrigins : false });
  await app.register(rateLimit, { global: false });

  // The web app forwards the visitor's IP so rate limits apply per visitor, not per Vercel function.
  const clientIp = (req: { headers: Record<string, unknown>; ip: string }) => {
    const fwd = req.headers["x-client-ip"];
    return opts.apiKey && req.headers["x-api-key"] === opts.apiKey && typeof fwd === "string" ? fwd : req.ip;
  };

  app.addHook("onRequest", async (req, reply) => {
    if (!opts.apiKey || req.url === "/healthz") return;
    if (req.headers["x-api-key"] !== opts.apiKey) return reply.code(401).send({ error: "unauthorized" });
  });

  // One Playwright browser, shared by scans and invoice PDFs.
  let browser: Browser | null = null;
  const getBrowser = async () => {
    if (!browser?.isConnected()) browser = await chromium.launch({ args: ["--disable-dev-shm-usage", "--no-sandbox"] });
    return browser;
  };

  // ---- Store accounts (paid audit) -------------------------------------------
  const mailer = createMailer((m) => app.log.info(m));
  const accountDb = new AccountDb(join(opts.dataDir, "nudgeaudit.db"));
  registerAccountRoutes(app, {
    db: accountDb,
    dataDir: resolve(opts.dataDir),
    siteUrl: opts.siteUrl,
    mailer,
    clientIp,
    log: (m) => app.log.warn(m),
  });
  registerOrdersRoutes(app, { db: accountDb, mailer, siteUrl: opts.siteUrl, log: (m) => app.log.warn(m) });
  // ---- Online payment (Razorpay; off until RAZORPAY_* are set) ----------------
  registerPaymentRoutes(app, {
    db: accountDb,
    dataDir: resolve(opts.dataDir),
    siteUrl: opts.siteUrl,
    mailer,
    clientIp,
    log: (m) => app.log.warn(m),
    renderPdf: async (inv, file) => writeInvoicePdf(inv, file, await getBrowser()),
  });

  // ---- Queue ----------------------------------------------------------------
  const queue: string[] = [];
  let running = 0;
  const pump = () => {
    while (running < opts.concurrency && queue.length) {
      const id = queue.shift()!;
      running++;
      void runOne(id).finally(() => {
        running--;
        pump();
      });
    }
  };
  const runOne = async (id: string) => {
    const row = store.get(id);
    if (!row) return;
    store.setRunning(id);
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), opts.scanTimeoutMs);
    try {
      const result = await scanStore(row.url, {
        mode: "quick",
        outDir: join(scansDir, id),
        browser: await getBrowser(),
        botInfoUrl: opts.botInfoUrl,
        minDelayMs: 1200,
        signal: ac.signal,
        log: (m) => app.log.info(m),
      });
      store.finish(id, result);
    } catch (e) {
      store.fail(id, e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(t);
    }
  };
  for (const r of store.unfinished()) queue.push(r.id);
  pump();

  // ---- Routes ---------------------------------------------------------------
  app.get("/healthz", async () => ({ ok: true, running, queued: queue.length }));

  app.post<{ Body: { url?: string } }>(
    "/api/scans",
    { config: { rateLimit: { max: 6, timeWindow: "1 hour", keyGenerator: clientIp } } },
    async (req, reply) => {
      let url: URL;
      try {
        url = normalizeStoreUrl(String(req.body?.url ?? ""));
      } catch (e) {
        return reply.code(400).send({ error: e instanceof Error ? e.message : "Invalid URL" });
      }
      if (!(await isPublicHost(url.hostname))) return reply.code(400).send({ error: "We couldn't find a public website at that address." });
      const host = url.host.replace(/^www\./, "");
      const recent = store.recentForHost(host, opts.reuseMs);
      if (recent) return reply.send(publicView(recent, store.hasLead(recent.id)));
      // A crowd of new scans must not pile up for hours: ask people to come back instead.
      if (queue.length >= (opts.maxQueue ?? 25)) {
        return reply.code(503).send({ error: "Lots of stores are being scanned right now. Please try again in a few minutes." });
      }
      const id = randomUUID();
      store.createScan(id, url.origin, host, clientIp(req));
      queue.push(id);
      pump();
      return reply.code(202).send({ ...publicView(store.get(id)!, false), position: queue.length });
    },
  );

  app.get<{ Params: { id: string } }>("/api/scans/:id", async (req, reply) => {
    const row = store.get(req.params.id);
    if (!row) return reply.code(404).send({ error: "not found" });
    const view = publicView(row, store.hasLead(row.id));
    return row.status === "queued" ? { ...view, position: queue.indexOf(row.id) + 1 } : view;
  });

  app.post<{ Params: { id: string }; Body: { email?: string; marketingConsent?: boolean } }>(
    "/api/scans/:id/unlock",
    { config: { rateLimit: { max: 20, timeWindow: "1 hour", keyGenerator: clientIp } } },
    async (req, reply) => {
      const row = store.get(req.params.id);
      if (!row) return reply.code(404).send({ error: "not found" });
      const email = String(req.body?.email ?? "").trim();
      if (!EMAIL.test(email)) return reply.code(400).send({ error: "Enter a valid email address." });
      const firstForEmail = !store.hasLeadEmail(row.id, email.toLowerCase());
      store.addLead(row.id, email.toLowerCase(), req.body?.marketingConsent === true);
      const view = publicView(row, true);
      if (firstForEmail && "result" in view && view.result) {
        const mail = fullListEmail(row.id, view.result, opts.siteUrl);
        mailer.send({ to: email, ...mail }).catch((e) => app.log.warn(`full-list mail failed: ${e instanceof Error ? e.message : e}`));
      }
      return view;
    },
  );

  app.get<{ Params: { id: string; file: string } }>("/api/scans/:id/shots/:file", async (req, reply) => {
    const { id, file } = req.params;
    if (!/^[0-9a-f-]{36}$/.test(id) || !/^f\d{2,3}\.jpg$/.test(file)) return reply.code(404).send();
    const p = join(scansDir, id, "shots", file);
    if (!existsSync(p)) return reply.code(404).send();
    return reply.header("content-type", "image/jpeg").header("cache-control", "private, max-age=86400").send(createReadStream(p));
  });

  const close = async () => {
    await app.close();
    await browser?.close().catch(() => undefined);
  };
  process.once("SIGTERM", () => void close().then(() => process.exit(0)));
  process.once("SIGINT", () => void close().then(() => process.exit(0)));

  await app.listen({ port: opts.port, host: opts.host });
  return app;
}
