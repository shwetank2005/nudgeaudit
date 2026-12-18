import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AccountDb } from "../src/accounts.js";
import { Plans, QUARTER_MS } from "../src/plans.js";
import { newFindings } from "../src/quarterly.js";
import type { ScanResult } from "../src/types.js";

function setup() {
  const db = new AccountDb(join(mkdtempSync(join(tmpdir(), "na-plans-")), "t.db"));
  let now = new Date("2026-12-22T10:00:00Z");
  const plans = new Plans(db, () => now);
  const user = db.ensureUser("founder@brand.in");
  const other = db.ensureUser("someone@else.in");
  const store = (u = user, host = "brand.in") => {
    const s = db.addStore(u.id, host, null);
    db.markVerified(s.id, "email_domain");
    return s;
  };
  const start = (s: { id: string; host: string }, u = user) => {
    const r = plans.startAudit(u.id, s);
    if (r.ok) db.createAudit(s.id, r.kind, r.purchaseId);
    return r;
  };
  const deliverAll = (storeId: string) => {
    for (const a of db.audits(storeId)) if (a.status !== "delivered") db.markDelivered(a.id, "NA-TEST");
  };
  return { db, plans, user, other, store, start, deliverAll, advance: (ms: number) => (now = new Date(now.getTime() + ms)) };
}

describe("plan limits", () => {
  it("refuses an audit without a plan, and allows one store before buying", () => {
    const t = setup();
    const s = t.store();
    expect(t.start(s)).toMatchObject({ ok: false });
    expect(t.plans.canAddStore(t.user.id, 1)).toMatch(/one store before buying/);
  });

  it("Self-audit: 1 store, first audit then 1 re-scan, then refused", () => {
    const t = setup();
    t.plans.grant(t.user.id, "self_audit", { paymentRef: "pay_1" });
    const s = t.store();
    expect(t.start(s)).toMatchObject({ ok: true, kind: "audit" });
    t.deliverAll(s.id);
    expect(t.start(s)).toMatchObject({ ok: true, kind: "rescan" });
    t.deliverAll(s.id);
    expect(t.start(s)).toMatchObject({ ok: false, error: expect.stringMatching(/used the re-scan/) });
    const s2 = t.store(t.user, "second.in");
    expect(t.start(s2)).toMatchObject({ ok: false, error: expect.stringMatching(/covers 1 store/) });
  });

  it("Pro: 3 stores, a 4th is refused, and a slot can't be swapped without an admin release", () => {
    const t = setup();
    t.plans.grant(t.user.id, "pro", { paymentRef: "pay_2" });
    expect(t.plans.storeLimit(t.user.id)).toBe(3);
    const hosts = ["a.in", "b.in", "c.in"].map((h) => t.store(t.user, h));
    for (const s of hosts) expect(t.start(s)).toMatchObject({ ok: true, kind: "audit" });
    expect(t.plans.canAddStore(t.user.id, 3)).toMatch(/covers 3 stores/);
    const d = t.store(t.user, "d.in");
    expect(t.start(d)).toMatchObject({ ok: false });
    t.plans.release(hosts[0]!.id, "domain moved to d.in");
    expect(t.start(d)).toMatchObject({ ok: true, kind: "audit" });
    expect(t.plans.history(t.user.id).map((h) => h.event).join("\n")).toMatch(/released a\.in.*domain moved/);
  });

  it("a domain covered by one account can't be covered by another", () => {
    const t = setup();
    t.plans.grant(t.user.id, "self_audit");
    t.plans.grant(t.other.id, "self_audit");
    expect(t.start(t.store())).toMatchObject({ ok: true });
    expect(t.start(t.store(t.other, "brand.in"), t.other)).toMatchObject({ ok: false, error: expect.stringMatching(/another account/) });
  });

  it("Partner pack: credits are store slots", () => {
    const t = setup();
    t.plans.grant(t.user.id, "partner", { credits: 2 });
    expect(t.start(t.store(t.user, "c1.in"))).toMatchObject({ ok: true });
    expect(t.start(t.store(t.user, "c2.in"))).toMatchObject({ ok: true });
    expect(t.start(t.store(t.user, "c3.in"))).toMatchObject({ ok: false });
  });

  it("a plan ends after a year", () => {
    const t = setup();
    t.plans.grant(t.user.id, "self_audit");
    const s = t.store();
    expect(t.start(s)).toMatchObject({ ok: true });
    t.advance(366 * 24 * 3600_000);
    t.deliverAll(s.id);
    expect(t.start(s)).toMatchObject({ ok: false, error: expect.stringMatching(/Buy a plan/) });
  });

  it("Pro stores are due an automatic re-scan every 91 days, 4 a year, after the first delivery", () => {
    const t = setup();
    t.plans.grant(t.user.id, "pro");
    const s = t.store();
    t.start(s);
    t.advance(QUARTER_MS);
    expect(t.plans.quarterlyDue()).toHaveLength(0); // first audit not delivered yet
    t.deliverAll(s.id);
    const due = t.plans.quarterlyDue();
    expect(due).toMatchObject([{ host: "brand.in", number: 1 }]);
    t.db.createAudit(s.id, "quarterly", due[0]!.purchaseId, "delivered");
    expect(t.plans.quarterlyDue()).toHaveLength(0);
    t.advance(QUARTER_MS);
    expect(t.plans.quarterlyDue()).toMatchObject([{ number: 2 }]);
  });

  it("Self-audit stores get no automatic re-scans", () => {
    const t = setup();
    t.plans.grant(t.user.id, "self_audit");
    const s = t.store();
    t.start(s);
    t.deliverAll(s.id);
    t.advance(QUARTER_MS * 2);
    expect(t.plans.quarterlyDue()).toHaveLength(0);
  });
});

describe("newFindings", () => {
  const r = (titles: string[]) =>
    ({
      checks: [{ check: "false_urgency", status: titles.length ? "fix" : "pass" }],
      findings: titles.map((title, i) => ({ id: String(i), check: "false_urgency", title })),
    }) as unknown as ScanResult;
  it("reports only findings that were not in the last report", () => {
    expect(newFindings(r(["Timer resets"]), r(["Timer resets"]))).toHaveLength(0);
    expect(newFindings(r(["Timer resets"]), r(["Timer resets", "Only 2 left"]))).toHaveLength(1);
    expect(newFindings(null, r(["Timer resets"]))).toHaveLength(1);
  });
});
