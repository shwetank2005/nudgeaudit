import { describe, expect, it } from "vitest";
import { buildChecks, classifyPreChecked, couldBeProductPath, dedupeKey, GRIEVANCE_TEXT, GRIEVANCE_WEAK, grievanceCandidates, looksLikeClosedStore, partialCoverage, scoreChecks, storeSubdomain } from "../src/analyze.js";
import { readStoreList } from "../src/batch.js";
import { parseCsv, toCsv } from "../src/csv.js";
import { isCheckoutUrl, isPrivateAddress, normalizeStoreUrl } from "../src/guard.js";
import { judgeTimer, parseCountdownSeconds, timerReset } from "../src/timer.js";
import type { ScanResult } from "../src/types.js";

describe("timer", () => {
  it("parses common countdown formats", () => {
    expect(parseCountdownSeconds("Sale ends in 00:15:00")).toBe(900);
    expect(parseCountdownSeconds("Ends in 2h 13m 45s")).toBe(2 * 3600 + 13 * 60 + 45);
    expect(parseCountdownSeconds("1 day 02:00:10")).toBe(86400 + 7210);
    expect(parseCountdownSeconds("02 Hours 13 Mins 45 Secs")).toBe(2 * 3600 + 13 * 60 + 45);
    expect(parseCountdownSeconds("Call 1800-123-4567")).toBeNull();
  });
  it("tells ticking from static", () => {
    expect(judgeTimer("00:15:00", "00:14:57", 2500)).toBe("ticking");
    expect(judgeTimer("Open 10:30:00", "Open 10:30:00", 2500)).toBe("static");
  });
  it("detects a timer that restarts for a new visitor", () => {
    expect(timerReset({ seconds: 900, at: 0 }, { seconds: 900, at: 120_000 })).toBe(true);
    expect(timerReset({ seconds: 900, at: 0 }, { seconds: 780, at: 120_000 })).toBe(false);
    expect(timerReset({ seconds: 897, at: 0 }, { seconds: 899, at: 20_000 })).toBe(true);
  });
});

describe("pre-ticked boxes", () => {
  it("classifies labels", () => {
    expect(classifyPreChecked("Add shipping protection for ₹49")).toBe("addon");
    expect(classifyPreChecked("Donate ₹10 to plant a tree")).toBe("addon");
    expect(classifyPreChecked("Send me offers on WhatsApp")).toBe("marketing");
    expect(classifyPreChecked("Subscribe & save 10%, delivered every 30 days")).toBe("subscription");
    expect(classifyPreChecked("Add gift wrap")).toBe("giftwrap");
    expect(classifyPreChecked("Remember me")).toBe("benign");
    expect(classifyPreChecked("One-time purchase")).toBe("benign");
    expect(classifyPreChecked("I agree to the terms and conditions")).toBe("terms");
  });
});

describe("guard", () => {
  it("normalizes store URLs", () => {
    expect(normalizeStoreUrl("brand.in").origin).toBe("https://brand.in");
    expect(() => normalizeStoreUrl("ftp://brand.in")).toThrow();
    expect(() => normalizeStoreUrl("localhost")).toThrow();
  });
  it("blocks private addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "::1", "fd00::1", "::ffff:10.0.0.1"])
      expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "23.227.38.65", "2606:4700::1"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("blocks checkout and payment URLs", () => {
    expect(isCheckoutUrl("https://brand.in/checkout")).toBe(true);
    expect(isCheckoutUrl("https://brand.in/checkouts/cn/abc")).toBe(true);
    expect(isCheckoutUrl("https://pdp.gokwik.co/x")).toBe(true);
    expect(isCheckoutUrl("https://api.razorpay.com/v1")).toBe(true);
    expect(isCheckoutUrl("https://brand.in/cart")).toBe(false);
    expect(isCheckoutUrl("https://brand.in/products/check-out-this-tee")).toBe(false);
  });
});

describe("scoring", () => {
  it("scores and bands", () => {
    const checks = buildChecks([], { pages: new Set(["home", "product", "cart"]), grievanceFound: true, countryOfOriginFound: true, entity: { legalName: true, address: true, contact: true }, addedToCart: true, modalsSeen: 0 });
    const s = scoreChecks(checks);
    expect(s.counts.not_checked).toBe(3); // bait and switch, subscription trap, SaaS billing
    expect(s.score).toBe(100);
    expect(s.band).toBe("low_risk");
  });
  it("dedupes findings that differ only in numbers", () => {
    expect(dedupeKey({ check: "false_urgency", evidence: "27 people viewing" })).toBe(dedupeKey({ check: "false_urgency", evidence: "31 people viewing" }));
  });
});

describe("csv", () => {
  it("round-trips quotes and guards formulas", () => {
    expect(parseCsv('a,b\n"x, y","he said ""hi"""\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"']]);
    expect(toCsv([["=HYPERLINK(1)"]])).toBe("'=HYPERLINK(1)\n");
  });
  it("reads a store list, dedupes and sorts by priority", () => {
    const list = readStoreList("brand,url,priority\nB co,https://b.in,B\nA co,a.in,A\nA dup,https://www.a.in/,A\n");
    expect(list.map((s) => s.brand)).toEqual(["A co", "B co"]);
  });
});

describe("discovery", () => {
  it("looks for the grievance officer on contact and privacy pages first", () => {
    const links = [
      "https://b.in/pages/about-us",
      "https://b.in/pages/contact-us-for-bulk-orders",
      "https://b.in/pages/terms-and-conditions",
      "https://b.in/pages/privacy-policy",
      "https://b.in/pages/cc-contact-us",
      "https://b.in/products/x",
    ];
    expect(grievanceCandidates(links, 3)).toEqual(["https://b.in/pages/cc-contact-us", "https://b.in/pages/privacy-policy", "https://b.in/pages/terms-and-conditions"]);
  });
  it("recognises the ways stores name a grievance contact", () => {
    expect(GRIEVANCE_TEXT.test("CONTACT & GRIEVANCE OFFICER")).toBe(true);
    expect(GRIEVANCE_TEXT.test("For any grievance addressal, please contact the person below")).toBe(true);
    expect(GRIEVANCE_TEXT.test("Grievance Redressal Mechanism")).toBe(true);
    expect(GRIEVANCE_TEXT.test("We value your feedback")).toBe(false);
  });
  it("does not take a home or about page for a product page", () => {
    expect(couldBeProductPath("/index.html")).toBe(false);
    expect(couldBeProductPath("/aboutus.html")).toBe(false);
    expect(couldBeProductPath("/collections/x/y.html")).toBe(false);
    expect(couldBeProductPath("/rose-oil-50ml.html")).toBe(true);
  });
  it("follows a landing page to its shop subdomain", () => {
    expect(storeSubdomain(["https://b.in/local"], ["https://shop.b.in/"])).toBe("https://shop.b.in/");
    expect(storeSubdomain(["https://b.in/local"], ["https://blog.b.in/"])).toBeNull();
    const many = Array.from({ length: 20 }, (_, i) => `https://b.in/p${i}`);
    expect(storeSubdomain(many, ["https://shop.b.in/"])).toBeNull();
  });
});

describe("report", async () => {
  const { renderCertificateHtml, renderBadgeSvg, renderReportHtml, writeAuditFiles } = await import("../src/report.js");
  const base: ScanResult = {
    version: 1, inputUrl: "https://shop.in", finalUrl: "https://shop.in/", host: "shop.in", platform: "shopify",
    startedAt: "2026-12-14T10:00:00Z", finishedAt: "2026-12-14T10:02:00Z", durationMs: 120000, mode: "full",
    score: 85, band: "low_risk", counts: { fix: 1, review: 0, pass: 12, not_checked: 4 },
    checks: buildChecks([], { pages: new Set(["home", "product", "cart"]), grievanceFound: true, countryOfOriginFound: true, entity: { legalName: true, address: true, contact: true }, addedToCart: true, modalsSeen: 0 }),
    findings: [], pages: [{ kind: "home", viewport: "desktop", url: "https://shop.in/", ok: true }],
  };
  const both = [...base.pages, { kind: "home" as const, viewport: "mobile" as const, url: "https://shop.in/", ok: true }];
  const final: ScanResult = { ...base, pages: both, counts: { ...base.counts, fix: 0, not_checked: 0 } };
  const biz = { businessName: "Shop Pvt Ltd" };
  it("marks the statement as draft while a fix finding is open", () => {
    expect(renderCertificateHtml(base, biz)).toContain("DRAFT");
    expect(renderCertificateHtml({ ...base, pages: both, counts: { ...base.counts, fix: 0 } }, biz)).toContain("not yet covered");
    expect(renderCertificateHtml(final, biz)).not.toContain("DRAFT");
    expect(renderBadgeSvg(base)).toContain("In progress");
  });
  it("keeps the statement a draft without mobile pages or the store's legal name", () => {
    expect(renderCertificateHtml({ ...final, pages: base.pages }, biz)).toContain("mobile pages not tested");
    expect(renderCertificateHtml(final)).toContain("legal name is missing");
  });
  it("adds the store's 'does not use' declaration only to a final statement", () => {
    expect(renderCertificateHtml(final, biz)).toContain("Shop Pvt Ltd declares that, on the audit date, shop.in does not use any of the dark patterns");
    expect(renderCertificateHtml(base, biz)).not.toContain("does not use any of the dark patterns");
  });
  it("leaves out the declaration while a review item is open, and adds it once the reviewer clears it", () => {
    const withReview: ScanResult = { ...final, checks: final.checks.map((c) => (c.check === "nagging" ? { ...c, status: "review" as const } : c)) };
    const open = renderCertificateHtml(withReview, biz);
    expect(open).not.toContain("does not use any of the dark patterns");
    expect(open).toContain("not yet cleared");
    const closed: ScanResult = { ...withReview, checks: withReview.checks.map((c) => (c.check === "nagging" ? { ...c, resolution: "Prompt shows once per visit by design; settings screenshot kept." } : c)) };
    const html = renderCertificateHtml(closed, biz);
    expect(html).toContain("does not use any of the dark patterns");
    expect(html).toContain("agreed are not dark patterns");
  });
  it("says checkout is covered only by the store's signed answer", () => {
    expect(renderCertificateHtml(final, biz)).toContain("Checkout and payment not tested.");
    expect(renderCertificateHtml({ ...final, checkoutDeclared: true }, biz)).toContain("Checkout: the store's signed answer");
  });
  it("says when findings were not reviewed by a person", async () => {
    expect(await renderReportHtml(base, "/nonexistent")).toContain("not yet been reviewed by a person");
  });
  it("refuses to write files for a failed scan", async () => {
    await expect(writeAuditFiles({ ...base, error: "timeout" }, "/tmp", null as never)).rejects.toThrow(/refusing/);
  });
});

describe("manual checks", async () => {
  const { applyManualChecks } = await import("../src/manual.js");
  const { mkdtemp, mkdir, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "na-manual-"));
  await mkdir(join(dir, "manual"));
  await writeFile(join(dir, "manual", "ad.png"), "x");
  const nc = (id: string) => ({ check: id as never, name: id, status: "not_checked" as const, findingIds: [] });
  const base = {
    version: 1, inputUrl: "", finalUrl: "", host: "shop.in", platform: "unknown", startedAt: "", finishedAt: "2026-12-14T10:00:00Z",
    durationMs: 0, mode: "full", score: 100, band: "low_risk", counts: { fix: 0, review: 0, pass: 0, not_checked: 3 },
    checks: [nc("subscription_trap"), nc("bait_and_switch"), nc("saas_billing")], findings: [], pages: [],
  } as unknown as ScanResult;

  it("covers all three with a signed questionnaire and an evidenced reviewer test", async () => {
    const { result, rejected } = await applyManualChecks(base, {
      reviewer: "R",
      questionnaire: { signedBy: "A, Director", sellsSubscriptions: false, offersFreeTrials: false, hasAutoRenewal: false },
      checks: { bait_and_switch: { status: "pass", method: "reviewer_test", note: "Ad price matched cart", evidence: ["manual/ad.png"] } },
    }, dir);
    expect(rejected).toEqual([]);
    expect(result.counts.not_checked).toBe(0);
    expect(result.checks.find((c) => c.check === "subscription_trap")?.applicable).toBe(false);
  });

  const cartPass = (id: string) => ({ check: id as never, name: id, status: "pass" as const, note: "Checked the cart after adding one item.", findingIds: [] });
  const withCart = { ...base, checks: [...base.checks, cartPass("basket_sneaking"), cartPass("drip_pricing")] } as ScanResult;
  const q = { signedBy: "A, Director", sellsSubscriptions: false, offersFreeTrials: false, hasAutoRenewal: false };
  it("passes cart-only checks only with the store's signed checkout answer", async () => {
    const none = await applyManualChecks(withCart, { reviewer: "R", questionnaire: q }, dir);
    expect(none.result.checks.find((c) => c.check === "drip_pricing")?.status).toBe("not_checked");
    expect(none.result.checkoutDeclared).toBe(false);
    const no = await applyManualChecks(withCart, { reviewer: "R", questionnaire: { ...q, checkoutAddsCharges: false } }, dir);
    expect(no.result.checks.find((c) => c.check === "drip_pricing")?.status).toBe("pass");
    expect(no.result.checkoutDeclared).toBe(true);
    const yes = await applyManualChecks(withCart, { reviewer: "R", questionnaire: { ...q, checkoutAddsCharges: true } }, dir);
    expect(yes.result.checks.find((c) => c.check === "drip_pricing")?.status).toBe("review");
    expect(yes.result.checks.find((c) => c.check === "basket_sneaking")?.status).toBe("pass");
  });
  it("closes a review item only with the reviewer's reason and evidence, never a fix item", async () => {
    const r = { ...base, checks: [...base.checks, { ...cartPass("nagging"), status: "review" as const }, { ...cartPass("forced_action"), status: "fix" as const }] } as ScanResult;
    const ok = { reason: "Shown once per visit by design; settings screenshot checked.", evidence: ["manual/ad.png"] };
    const { result, rejected } = await applyManualChecks(r, { reviewer: "R", reviewed: { nagging: ok, forced_action: ok } }, dir);
    expect(result.checks.find((c) => c.check === "nagging")?.resolution).toMatch(/once per visit/);
    expect(result.checks.find((c) => c.check === "forced_action")?.resolution).toBeUndefined();
    expect(rejected.some((x) => x.startsWith("Forced action"))).toBe(true);
    const noEvidence = await applyManualChecks(r, { reviewer: "R", reviewed: { nagging: { reason: ok.reason, evidence: [] } } }, dir);
    expect(noEvidence.result.checks.find((c) => c.check === "nagging")?.resolution).toBeUndefined();
    const short = await applyManualChecks(r, { reviewer: "R", reviewed: { nagging: { reason: "fine", evidence: ok.evidence } } }, dir);
    expect(short.result.checks.find((c) => c.check === "nagging")?.resolution).toBeUndefined();
  });

  it("keeps checks uncovered without a signature or evidence", async () => {
    const { result, rejected } = await applyManualChecks(base, {
      reviewer: "R",
      questionnaire: { sellsSubscriptions: false, offersFreeTrials: false, hasAutoRenewal: false },
      checks: { bait_and_switch: { status: "pass", method: "reviewer_test", note: "", evidence: ["manual/missing.png"] } },
    }, dir);
    expect(result.counts.not_checked).toBe(3);
    expect(rejected.length).toBe(3);
  });
});

describe("report items", async () => {
  const { reportItems } = await import("../src/report.js");
  const f = (id: string, viewport: "desktop" | "mobile", evidence: string) => ({
    id, check: "false_urgency" as const, severity: "fix" as const, title: "A live viewer or sales counter on the product page pushes buyers to act now",
    evidence, page: "product" as const, viewport, url: "https://s.in/p", confidence: 0.9,
  });
  const r = { findings: [f("a", "desktop", "7 sold"), f("b", "desktop", "100 viewing"), f("c", "mobile", "7 sold")], checks: [], pages: [] } as unknown as ScanResult;
  it("keeps two different findings on the same page and merges the other device", () => {
    const items = reportItems(r);
    expect(items.length).toBe(2);
    expect(items.map((i) => i.seenOn).sort()).toEqual(["Product page, desktop", "Product page, desktop and mobile"]);
  });
});

describe("accounts", async () => {
  const { emailMatchesHost, pageHasToken } = await import("../src/accounts.js");
  const { encrypt, decrypt, secretKey } = await import("../src/secrets.js");
  it("accepts only the store's own email domain", () => {
    expect(emailMatchesHost("a@brand.in", "shop.brand.in")).toBe(true);
    expect(emailMatchesHost("a@brand.in", "brand.in")).toBe(true);
    expect(emailMatchesHost("a@gmail.com", "brand.in")).toBe(false);
    expect(emailMatchesHost("a@notbrand.in", "brand.in")).toBe(false);
  });
  it("finds the ownership tag only with the exact token", () => {
    expect(pageHasToken('<head><meta name="nudgeaudit-verify" content="na-abc"></head>', "na-abc")).toBe(true);
    expect(pageHasToken('<meta content="na-abc" name="nudgeaudit-verify" />', "na-abc")).toBe(true);
    expect(pageHasToken('<meta name="nudgeaudit-verify" content="na-abcd">', "na-abc")).toBe(false);
    expect(pageHasToken("<p>na-abc</p>", "na-abc")).toBe(false);
  });
  it("encrypts test logins", () => {
    const key = secretKey("ab".repeat(32))!;
    const blob = encrypt("secret", key);
    expect(blob).not.toContain("secret");
    expect(decrypt(blob, key)).toBe("secret");
  });
});

describe("invoice", async () => {
  const { invoiceTotals, rupeesInWords, validateInvoice } = await import("../src/invoice.js");
  const base = { number: "NA/26-27/0001", date: "2026-12-22", buyer: { name: "B", address: ["x"], state: "Karnataka", stateCode: "29" }, lines: [{ description: "Self-audit", qty: 1, rate: 4999 }] };
  it("charges CGST+SGST in Karnataka and IGST elsewhere", () => {
    expect(invoiceTotals(base)).toMatchObject({ taxable: 4999, cgst: 449.91, sgst: 449.91, igst: 0, total: 5898.82 });
    expect(invoiceTotals({ ...base, buyer: { ...base.buyer, state: "Maharashtra", stateCode: "27" } })).toMatchObject({ igst: 899.82, cgst: 0, total: 5898.82 });
  });
  it("writes amounts in Indian words", () => {
    expect(rupeesInWords(5898.82)).toBe("Rupees Five Thousand Eight Hundred Ninety Eight and Eighty Two Paise Only");
    expect(rupeesInWords(1234567)).toBe("Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven Only");
  });
  it("rejects a GSTIN from another state", () => {
    expect(validateInvoice({ ...base, buyer: { ...base.buyer, gstin: "27ABCDE1234F1Z5" } }).join()).toMatch(/state code/);
  });
});

describe("partial coverage", () => {
  const page = (kind: "home" | "product" | "cart", ok = true, skippedByRobots = false) => ({ kind, viewport: "desktop" as const, url: "u", ok, skippedByRobots });
  it("marks a full scan partial when robots.txt keeps us out of the cart", () => {
    const p = partialCoverage({ mode: "full", pages: [page("home"), page("product"), page("cart", false, true)] });
    expect(p?.missing).toEqual(["cart"]);
    expect(p?.reasons[0]).toMatch(/robots\.txt/);
  });
  it("marks a scan partial when no product page was reached", () => {
    expect(partialCoverage({ mode: "quick", pages: [page("home")] })?.missing).toEqual(["product"]);
    expect(partialCoverage({ mode: "full", pages: [page("home")] })?.missing).toEqual(["product", "cart"]);
  });
  it("is not partial when product (and cart in full mode) were checked, or the scan failed", () => {
    expect(partialCoverage({ mode: "quick", pages: [page("home"), page("product")] })).toBeUndefined();
    expect(partialCoverage({ mode: "full", pages: [page("home"), page("product"), page("cart")] })).toBeUndefined();
    expect(partialCoverage({ mode: "full", pages: [page("home")], error: "x" })).toBeUndefined();
  });
});

describe("accuracy fixes, 19 Dec hand-check", () => {
  it("reads 'Grievances and Redressal' as a weak grievance mention, not a named officer", () => {
    const t = "Grievances and Redressal: write to support@brand.in";
    expect(GRIEVANCE_TEXT.test(t)).toBe(false);
    expect(GRIEVANCE_WEAK.test(t)).toBe(true);
  });
  it("gives a weak grievance mention a review, not a fix", () => {
    const base = { pages: new Set(["home"] as const), grievanceFound: false, countryOfOriginFound: false, entity: { legalName: true, address: true, contact: true }, addedToCart: false, modalsSeen: 0 };
    const g = (cov: Parameters<typeof buildChecks>[1]) => buildChecks([], cov).find((c) => c.check === "grievance_officer")!;
    expect(g({ ...base, pages: new Set(["home"]) }).status).toBe("fix");
    expect(g({ ...base, pages: new Set(["home"]), grievanceWeak: true }).status).toBe("review");
  });
  it("spots coming-soon and password pages", () => {
    expect(looksLikeClosedStore("https://x.in/password", "X", "Enter store using password")).toBe(true);
    expect(looksLikeClosedStore("https://priyaasi.com/", "Priyaasi", "Coming soon. Sign up to hear when we launch.")).toBe(true);
    expect(looksLikeClosedStore("https://x.in/", "X", "New arrivals coming soon! " + "Shop rings necklaces ".repeat(200))).toBe(false);
    expect(looksLikeClosedStore("https://x.in/", "X", "Shop rings and necklaces")).toBe(false);
  });
});

describe("drip pricing: optional COD fee notes", () => {
  it("treats a stated COD fee policy as a review, not a hidden charge", async () => {
    const { dripPricing } = await import("../src/analyze.js");
    const d = dripPricing([{ mark: "m", text: "Cash on Delivery (COD): COD is available on orders above ₹1,500. A non-refundable COD handling fee of ₹100 will be applied at checkout." }], "Temple Work Jhumkas ₹1,999");
    expect(d[0]!.severity).toBe("review");
    const e = dripPricing([{ mark: "m", text: "Platform fee ₹49" }], "Temple Work Jhumkas ₹1,999");
    expect(e[0]!.severity).toBe("fix");
  });
});
