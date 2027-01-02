/**
 * Automatic re-scan every 3 months for Pro stores. Run once a day from cron on the server:
 *   0 3 * * *  cd /srv/nudgeaudit/packages/scanner && npx tsx src/cli.ts admin quarterly
 *
 * For each store that is due, it runs a full scan and writes the report. If the scan finds nothing
 * new since the last delivered report, the new report is delivered to the store's account at once.
 * If it finds something new, it waits for a person to check the new findings
 * (`admin deliver <auditId> <dir>`), as the site promises.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Browser } from "playwright";
import { type AccountDb, deliverAudit } from "./accounts.js";
import type { Mailer } from "./mailer.js";
import type { Plans } from "./plans.js";
import { writeAuditFiles } from "./report.js";
import { scanStore } from "./scan.js";
import type { ScanResult } from "./types.js";

export interface QuarterlyOptions {
  db: AccountDb;
  plans: Plans;
  dataDir: string;
  browser: Browser;
  mailer: Mailer;
  siteUrl: string;
  botInfoUrl?: string;
  log: (msg: string) => void;
  dryRun?: boolean;
}

const key = (f: { check: string; title: string }) => `${f.check}|${f.title}`;

/** Findings (fix or review) in `next` that were not in `prev`. */
export function newFindings(prev: ScanResult | null, next: ScanResult): ScanResult["findings"] {
  const open = (r: ScanResult) => r.findings.filter((f) => r.checks.find((c) => c.check === f.check && (c.status === "fix" || c.status === "review")));
  if (!prev) return open(next);
  const seen = new Set(open(prev).map(key));
  return open(next).filter((f) => !seen.has(key(f)));
}

async function lastDeliveredResult(db: AccountDb, dataDir: string, storeId: string): Promise<ScanResult | null> {
  for (const a of db.audits(storeId)) {
    if (a.status !== "delivered") continue;
    const p = join(dataDir, "audits", a.id, "result.json");
    if (existsSync(p)) return JSON.parse(await readFile(p, "utf8")) as ScanResult;
  }
  return null;
}

export async function runQuarterly(o: QuarterlyOptions) {
  const due = o.plans.quarterlyDue();
  o.log(`${due.length} store(s) due an automatic re-scan`);
  const summary: { host: string; result: string }[] = [];
  for (const d of due) {
    if (o.dryRun) {
      summary.push({ host: d.host, result: `due (re-scan ${d.number} of 4), dry run` });
      continue;
    }
    const store = o.db.storeById(d.storeId)!;
    const out = join(o.dataDir, "quarterly", `${d.host}-${new Date().toISOString().slice(0, 10)}`);
    const r = await scanStore(`https://${d.host}`, { mode: "full", outDir: out, browser: o.browser, botInfoUrl: o.botInfoUrl, sweep: 100, log: o.log });
    if (r.error) {
      // No audit row: the store stays due and is retried on the next run.
      o.log(`${d.host}: scan failed (${r.error}); will retry tomorrow`);
      summary.push({ host: d.host, result: `scan failed: ${r.error}` });
      continue;
    }
    const files = await writeAuditFiles(r, out, o.browser, { businessName: store.business_name ?? undefined, siteUrl: o.siteUrl });
    const fresh = newFindings(await lastDeliveredResult(o.db, o.dataDir, d.storeId), r);
    const audit = o.db.createAudit(d.storeId, "quarterly", d.purchaseId, "in_review");
    o.plans.log(d.userId, `automatic re-scan ${d.number} of 4 for ${d.host}: score ${r.score}, ${fresh.length} new finding(s)`);
    const account = `${o.siteUrl.replace(/\/$/, "")}/account`;
    if (fresh.length === 0) {
      await deliverAudit(o.db, o.dataDir, audit.id, out, files.reportId);
      summary.push({ host: d.host, result: `delivered automatically (score ${r.score}, nothing new)` });
      await o.mailer
        .send({
          to: d.email,
          subject: `Your 3-monthly NudgeAudit re-scan of ${d.host}`,
          text: `We re-scanned ${d.host} and found nothing new since your last report. Score: ${r.score}/100.\n\nYour new report is in your account: ${account}`,
          html: `<p>We re-scanned ${d.host} and found nothing new since your last report. Score: ${r.score}/100.</p><p><a href="${account}">Open your account</a> for the new report.</p>`,
        })
        .catch((e) => o.log(`${d.host}: mail failed: ${e instanceof Error ? e.message : e}`));
    } else {
      summary.push({ host: d.host, result: `NEEDS REVIEW: ${fresh.length} new finding(s). Check them, then: admin deliver ${audit.id} ${out}` });
    }
  }
  return summary;
}
