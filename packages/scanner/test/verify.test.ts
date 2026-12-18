import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Store } from "../src/db.js";
import { AccountDb, deliverAudit, purgeExpired, statusBadge, verifyStatement } from "../src/accounts.js";
import type { Mail } from "../src/mailer.js";
import { reportId } from "../src/report.js";
import type { ScanResult } from "../src/types.js";

function result(host: string, finishedAt: string, fix = 0): ScanResult {
  return {
    url: `https://${host}`, finalUrl: `https://${host}/`, host, platform: "shopify", mode: "full", startedAt: finishedAt, finishedAt, durationMs: 1000,
    score: fix ? 70 : 95, band: fix ? "needs_attention" : "low_risk",
    counts: { fix, review: 1, pass: 10, not_checked: fix ? 1 : 0 },
    checks: [], findings: [],
    pages: [{ kind: "home", viewport: "desktop", url: `https://${host}/`, ok: true }, { kind: "cart", viewport: "mobile", url: `https://${host}/cart`, ok: true }],
  } as unknown as ScanResult;
}

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "na-verify-"));
  new Store(join(dir, "t.db"));
  const db = new AccountDb(join(dir, "t.db"));
  const user = db.ensureUser("founder@brand.in");
  const s = db.addStore(user.id, "brand.in", "Brand Pvt Ltd");
  db.markVerified(s.id, "email_domain");
  const audit = db.createAudit(s.id);
  const scanDir = (r: ScanResult) => {
    const d = join(dir, `scan-${r.host}-${r.finishedAt.slice(0, 10)}`);
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, "result.json"), JSON.stringify(r));
    for (const f of ["report.pdf", "certificate.pdf", "badge.svg"]) writeFileSync(join(d, f), "x");
    return d;
  };
  const sent: Mail[] = [];
  const notify = { mailer: { send: async (m: Mail) => void sent.push(m) }, siteUrl: "https://nudgeaudit.in" };
  return { dir, db, user, store: s, audit, scanDir, sent, notify };
}

describe("statement verification", () => {
  it("delivers, emails the owner and shows the statement as valid", async () => {
    const t = setup();
    const r = result("brand.in", "2026-12-22T10:00:00Z");
    await deliverAudit(t.db, t.dir, t.audit.id, t.scanDir(r), reportId(r), t.notify);
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0]).toMatchObject({ to: "founder@brand.in" });
    expect(t.sent[0]!.text).toContain(`/v/${reportId(r)}`);
    const v = await verifyStatement(t.db, t.dir, reportId(r), new Date("2027-01-10T00:00:00Z"));
    expect(v).toMatchObject({ host: "brand.in", businessName: "Brand Pvt Ltd", status: "valid" });
    expect(JSON.stringify(v)).not.toContain("founder@brand.in");
    expect(await statusBadge(t.db, t.dir, reportId(r))).toContain("Completed");
  });

  it("refuses files made for another website", async () => {
    const t = setup();
    const r = result("other.in", "2026-12-22T10:00:00Z");
    await expect(deliverAudit(t.db, t.dir, t.audit.id, t.scanDir(r), reportId(r))).rejects.toThrow(/for other\.in/);
    expect(t.db.auditById(t.audit.id)!.status).not.toBe("delivered");
  });

  it("shows draft, expired and withdrawn", async () => {
    const t = setup();
    const r = result("brand.in", "2026-12-22T10:00:00Z", 2);
    await deliverAudit(t.db, t.dir, t.audit.id, t.scanDir(r), reportId(r));
    const id = reportId(r);
    expect((await verifyStatement(t.db, t.dir, id, new Date("2027-01-01")))!.status).toBe("draft");
    expect((await verifyStatement(t.db, t.dir, id, new Date("2028-01-01")))!.status).toBe("expired");
    t.db.withdraw(id, "test");
    expect((await verifyStatement(t.db, t.dir, id))!.status).toBe("withdrawn");
    expect(await statusBadge(t.db, t.dir, id)).toContain("Withdrawn");
    expect(await verifyStatement(t.db, t.dir, "NA-2026-ZZZZZZ")).toBeNull();
    expect(await verifyStatement(t.db, t.dir, "../etc")).toBeNull();
  });
});

describe("retention purge", () => {
  it("deletes old free scans, old IPs and paid files after 15 months, but keeps the public statement", async () => {
    const t = setup();
    const r = result("brand.in", "2026-12-22T10:00:00Z");
    await deliverAudit(t.db, t.dir, t.audit.id, t.scanDir(r), reportId(r));
    const d = t.db.db;
    d.prepare("INSERT INTO scans (id, url, host, status, created_at, client_ip) VALUES ('old', 'u', 'h', 'done', '2026-12-01T00:00:00Z', '1.2.3.4')").run();
    d.prepare("INSERT INTO scans (id, url, host, status, created_at, client_ip) VALUES ('mid', 'u', 'h', 'done', '2027-02-10T00:00:00Z', '1.2.3.4')").run();
    mkdirSync(join(t.dir, "scans", "old"), { recursive: true });
    const s1 = await purgeExpired(t.db, t.dir, { now: new Date("2027-03-15T00:00:00Z") });
    expect(s1).toEqual({ freeScans: 1, ipAddresses: 1, paidAudits: 0 });
    expect(existsSync(join(t.dir, "scans", "old"))).toBe(false);
    expect(d.prepare("SELECT client_ip FROM scans WHERE id = 'mid'").get()).toEqual({ client_ip: null });
    expect(existsSync(join(t.dir, "audits", t.audit.id))).toBe(true);
    const s2 = await purgeExpired(t.db, t.dir, { now: new Date("2028-04-01T00:00:00Z") });
    expect(s2.paidAudits).toBe(1);
    expect(existsSync(join(t.dir, "audits", t.audit.id))).toBe(false);
    expect((await verifyStatement(t.db, t.dir, reportId(r), new Date("2028-04-01")))!.status).toBe("expired");
  });
});
