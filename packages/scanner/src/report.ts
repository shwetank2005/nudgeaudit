/**
 * Turns a ScanResult into the evidence report (PDF), the self-audit statement
 * ("certificate", PDF) and a storefront badge (SVG), using the brand template.
 *
 * Honesty rules baked in here:
 * - The statement is marked DRAFT while any "fix" finding is open or any check is not yet covered.
 * - Automated findings are labelled as not yet reviewed by a person unless `reviewedBy` is given.
 * - Scope lists only the pages that actually loaded; checkout and payment are never tested.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Browser } from "playwright";
import { CHECK_BY_ID } from "./catalogue.js";
import { SWEEP_LABEL } from "./sweep.js";
import type { CheckResult, CheckStatus, Finding, ScanResult } from "./types.js";

export interface ReportOptions {
  /** Legal name of the business, if known. */
  businessName?: string;
  /** Person who reviewed the findings; omit for an unreviewed automated run. */
  reviewedBy?: string;
  /** Public site base for verify links. */
  siteUrl?: string;
  /** Mark every page "SAMPLE DATA" (for the public sample report on the website). */
  sample?: boolean;
}

/** Adds a "SAMPLE DATA" tag to every page of a rendered report or statement. */
function markSample(html: string, on?: boolean): string {
  if (!on) return html;
  const tag = '<div style="position:absolute;top:4mm;left:50%;transform:translateX(-50%);z-index:5;font:700 7pt/1 Inter,sans-serif;letter-spacing:.14em;color:#b45309;background:#fef3e2;border:1px solid #f2a33a;padding:1.2mm 3mm;border-radius:3mm">SAMPLE DATA · NOT A REAL STORE</div>';
  return html.replace(/(<section class="page[^"]*">)/g, `$1${tag}`);
}

export interface ReportFiles {
  reportPdf: string;
  reportHtml: string;
  certificatePdf: string;
  certificateHtml: string;
  badgeSvg: string;
  reportId: string;
}

const STATUS_LABEL: Record<CheckStatus, string> = { fix: "Fix now", review: "Review", pass: "Passed", not_checked: "Not checked" };
const STATUS_CLS: Record<CheckStatus, string> = { fix: "fix", review: "review", pass: "pass", not_checked: "na" };
const BAND_LABEL: Record<ScanResult["band"], string> = { low_risk: "Low risk", needs_attention: "Needs attention", high_risk: "Fix before 1 Jan" };
const PAGE_LABEL = { home: "Home page", collection: "Collection page", product: "Product page", cart: "Cart" } as const;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function reportId(r: ScanResult): string {
  const h = createHash("sha256").update(`${r.host}|${r.finishedAt}`).digest("hex").slice(0, 6).toUpperCase();
  return `NA-${r.finishedAt.slice(0, 4)}-${h}`;
}

function istDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}
function istDateTime(iso: string): string {
  return `${new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" })} IST`;
}
function nextYear(iso: string): string {
  const d = new Date(iso);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
}

/** "home, collection, product and cart; desktop and mobile" from the pages that loaded. */
export function scopeText(r: ScanResult): { pages: string; devices: string; count: number } {
  const ok = r.pages.filter((p) => p.ok);
  const kinds = [...new Set(ok.map((p) => p.kind))].map((k) => PAGE_LABEL[k].replace(" page", "").toLowerCase());
  const devices = [...new Set(ok.map((p) => p.viewport))];
  const list = kinds.length > 1 ? `${kinds.slice(0, -1).join(", ")} and ${kinds.at(-1)}` : (kinds[0] ?? "none");
  return { pages: list, devices: devices.length === 2 ? "desktop and mobile" : (devices[0] ?? "none"), count: ok.length };
}

const LOGO = (dark: boolean, h: number) => `
<svg viewBox="0 0 300 64" height="${h}" role="img" aria-label="NudgeAudit">
  <rect x="0" y="0" width="64" height="64" rx="14" ${dark ? 'fill="#FFFFFF" fill-opacity="0.08" stroke="#2EC4A6" stroke-opacity="0.35"' : 'fill="#0B1F33"'}/>
  <circle cx="28" cy="28" r="15" fill="none" stroke="#2EC4A6" stroke-width="5"/>
  <line x1="39" y1="39" x2="50" y2="50" stroke="#2EC4A6" stroke-width="6" stroke-linecap="round"/>
  <path d="M21 28.5 L26 33.5 L35.5 23" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="80" y="42" font-family="Inter, 'Helvetica Neue', Arial, sans-serif" font-size="30" font-weight="700" letter-spacing="-0.6" fill="${dark ? "#FFFFFF" : "#0B1F33"}">Nudge<tspan fill="${dark ? "#2EC4A6" : "#0E8F7E"}">Audit</tspan></text>
</svg>`;

const CSS = `
@page { size: A4; margin: 0; }
:root { --ink:#0B1F33; --ink-2:#33475B; --muted:#5B6B78; --line:#D5DDE3; --soft:#F3F6F8; --teal:#0E8F7E; --teal-2:#2EC4A6; --teal-soft:#E3F5F1; --amber:#B45309; --amber-soft:#FEF3E2; --red:#B42318; --red-soft:#FDECEA; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body { font-family: Inter, "Helvetica Neue", Arial, sans-serif; color: var(--ink); font-size: 10.5pt; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { width: 210mm; height: 297mm; padding: 18mm 18mm 16mm; position: relative; page-break-after: always; overflow: hidden; }
.page:last-child { page-break-after: auto; }
.head { display: flex; justify-content: space-between; align-items: center; padding-bottom: 6mm; border-bottom: 1px solid var(--line); margin-bottom: 8mm; }
.head .meta { font-size: 8.5pt; color: var(--muted); text-align: right; }
.foot { position: absolute; left: 18mm; right: 18mm; bottom: 10mm; display: flex; justify-content: space-between; gap: 6mm; font-size: 8pt; color: var(--muted); border-top: 1px solid var(--line); padding-top: 3mm; }
h1 { font-size: 26pt; line-height: 1.1; letter-spacing: -0.02em; margin: 0 0 3mm; }
h2 { font-size: 15pt; letter-spacing: -0.01em; margin: 0 0 4mm; line-height: 1.2; }
h3 { font-size: 11.5pt; margin: 0 0 2mm; }
.eyebrow { font-size: 8.5pt; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--teal); margin-bottom: 3mm; }
.muted { color: var(--muted); }
.cover { background: var(--ink); color: #fff; }
.cover .head { border-bottom-color: rgba(255,255,255,.15); }
.cover .head .meta { color: rgba(255,255,255,.6); }
.cover .eyebrow { color: var(--teal-2); }
.cover h1 { color: #fff; margin-top: 30mm; }
.cover .store { font-size: 13pt; color: rgba(255,255,255,.8); margin-bottom: 14mm; }
.scorecard { display: grid; grid-template-columns: 52mm 1fr; gap: 8mm; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.14); border-radius: 5mm; padding: 8mm; }
.score { text-align: center; }
.score .num { font-size: 44pt; font-weight: 800; letter-spacing: -0.03em; line-height: 1; }
.score .of { font-size: 10pt; color: rgba(255,255,255,.6); }
.band { display: inline-block; margin-top: 3mm; font-size: 8.5pt; font-weight: 700; padding: 1mm 3mm; border-radius: 3mm; }
.band.partial { background: rgba(255,255,255,.14); color: #fff; } .band.low_risk { background: var(--teal-soft); color: var(--teal); } .band.needs_attention { background: var(--amber-soft); color: var(--amber); } .band.high_risk { background: var(--red-soft); color: var(--red); }
.countlabel { font-size: 7.5pt; text-transform: uppercase; letter-spacing: .06em; color: rgba(255,255,255,.55); margin-bottom: 3mm; }
.countnote { font-size: 8.5pt; color: rgba(255,255,255,.7); margin-top: 4mm; }
.counts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4mm; align-content: center; }
.count { border-left: 2px solid; padding-left: 3mm; }
.count b { display: block; font-size: 20pt; line-height: 1.1; }
.count span { font-size: 8.5pt; color: rgba(255,255,255,.7); }
.count.fix { border-color: var(--red); } .count.review { border-color: #F2A33A; } .count.pass { border-color: var(--teal-2); } .count.na { border-color: rgba(255,255,255,.3); }
.cover-facts { margin-top: 12mm; display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; font-size: 9pt; }
.cover-facts dt { color: rgba(255,255,255,.55); font-size: 7.5pt; text-transform: uppercase; letter-spacing: .06em; margin-bottom: 1mm; }
.cover-facts dd { margin: 0; color: #fff; }
.cover .note { margin-top: 12mm; font-size: 9pt; color: rgba(255,255,255,.65); max-width: 150mm; }
.cover .foot { color: rgba(255,255,255,.55); border-top-color: rgba(255,255,255,.15); }
table { width: 100%; border-collapse: collapse; font-size: 9pt; }
th { text-align: left; font-size: 7.5pt; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); font-weight: 600; padding: 2mm 2.5mm; border-bottom: 1.5px solid var(--ink); }
td { padding: 2mm 2.5mm; border-bottom: 1px solid var(--line); vertical-align: top; }
td.n { color: var(--muted); width: 8mm; }
td.s { width: 24mm; }
.pill { display: inline-block; font-size: 7.5pt; font-weight: 700; padding: .6mm 2.2mm; border-radius: 3mm; white-space: nowrap; }
.pill.fix { background: var(--red-soft); color: var(--red); } .pill.review { background: var(--amber-soft); color: var(--amber); } .pill.pass { background: var(--teal-soft); color: var(--teal); } .pill.na { background: var(--soft); color: var(--muted); }
.section-gap { margin-top: 8mm; }
.summary table { font-size: 8.5pt; }
.summary td { padding: 1.5mm 2.5mm; }
.summary .section-gap { margin-top: 5mm; }
.summary h2 { font-size: 13pt; margin-bottom: 2.5mm; }
.summary .head { margin-bottom: 6mm; }
.scope table { font-size: 8pt; }
.scope td { padding: 1.2mm 2.5mm; }
.scope .section-gap { margin-top: 6mm; }
.finding-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 6mm; margin-bottom: 4mm; }
.shot { border: 1px solid var(--line); border-radius: 3mm; overflow: hidden; background: #fff; }
.shot .bar { background: var(--soft); border-bottom: 1px solid var(--line); padding: 1.5mm 3mm; font-size: 7.5pt; color: var(--muted); display: flex; gap: 1.5mm; align-items: center; white-space: nowrap; overflow: hidden; }
.shot img { display: block; width: 100%; max-height: 105mm; object-fit: contain; object-position: top; background: #fff; }
.shot .none { padding: 10mm; text-align: center; color: var(--muted); font-size: 9pt; }
.dot { width: 2mm; height: 2mm; border-radius: 50%; background: var(--line); display: inline-block; flex: none; }
.kv { display: grid; grid-template-columns: 1fr 1fr; gap: 0 8mm; font-size: 9pt; margin: 5mm 0 0; }
.kv dt { font-size: 7.5pt; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); margin-top: 3mm; }
.kv dd { margin: .8mm 0 0; overflow-wrap: anywhere; }
.fixbox { background: var(--teal-soft); border-radius: 3mm; padding: 4mm 5mm; margin-top: 5mm; }
.fixbox h3 { color: var(--teal); }
.fixbox p { margin: 0; }
.rule { font-size: 8.5pt; background: var(--soft); border-left: 3px solid var(--ink); padding: 3mm 4mm; margin-top: 5mm; }
.limits { font-size: 9pt; color: var(--ink-2); padding-left: 5mm; }
.limits li { margin-bottom: 1.8mm; }
.draft { position: absolute; top: 9mm; right: 18mm; font-size: 7.5pt; font-weight: 700; letter-spacing: .08em; color: var(--amber); background: var(--amber-soft); padding: 1mm 2.5mm; border-radius: 3mm; }
`;

function head(r: ScanResult, id: string, dark = false) {
  return `<div class="head">${LOGO(dark, dark ? 34 : 26)}<div class="meta">${dark ? `Report ${id}<br>Confidential to the store owner` : `${esc(r.host)} · ${istDate(r.finishedAt)}`}</div></div>`;
}
function foot(n: number, total: number) {
  return `<div class="foot"><span>NudgeAudit</span><span>Self-audit aid. Not legal advice. Not a government certification.</span><span>${n} / ${total}</span></div>`;
}

/**
 * What gets a page in the report. Findings seen on both desktop and mobile on the
 * same page are merged, and a check that failed without a specific finding (e.g.
 * "no grievance officer found") gets its own item, so every "fix" or "review"
 * check in the summary has at least one finding page.
 */
interface ReportItem {
  check: CheckResult["check"];
  severity: "fix" | "review";
  title: string;
  evidence: string;
  seenOn: string;
  url?: string;
  screenshot?: string;
  confidence: number;
}

/** Headline for a check that failed because something is missing, rather than because of one thing we saw. */
const MISSING_TITLE: Partial<Record<CheckResult["check"], string>> = {
  grievance_officer: "Grievance officer details are not shown on the site",
  country_of_origin: "The product page does not state a country of origin",
  entity_details: "Business details are incomplete on the site",
  prior_price: "Discounts don't show the 30-day prior price",
};

/** Where a "missing" check was looked for. */
function missingSeenOn(r: ScanResult, check: CheckResult["check"]): string {
  const ok = r.pages.filter((p) => p.ok);
  const where = check === "country_of_origin" || check === "prior_price" ? ok.filter((p) => p.kind === "product") : ok;
  const devices = [...new Set(where.map((p) => p.viewport))].sort().join(" and ");
  if (check === "country_of_origin" || check === "prior_price") return `Product page, ${devices || "desktop"}`;
  return `All ${ok.length} pages visited (listed on the last page)`;
}

export function reportItems(r: ScanResult): ReportItem[] {
  const items: ReportItem[] = [];
  // Merge only the same finding seen on the other device: same check, page and title, one per viewport.
  const open = new Map<string, { item: ReportItem; viewports: string[]; page: string; evidence: string[] }>();
  const all: { item: ReportItem; viewports: string[]; page: string; evidence: string[] }[] = [];
  for (const f of r.findings) {
    // Older results: word voucher scarcity labels as such (newer scans already do).
    const title = f.check === "false_urgency" && /^Low-stock message/.test(f.title) && /voucher|coupon|gift card/i.test(f.evidence) ? f.title.replace(/^Low-stock message on the (.+?); confirm it reflects real inventory$/, "Scarcity label on gift-voucher or coupon offers on the $1; confirm it is real") : f.title;
    const key = `${f.check}|${f.page}|${title}`;
    const hit = open.get(key);
    if (hit && !hit.viewports.includes(f.viewport)) {
      hit.viewports.push(f.viewport);
      if (!hit.evidence.includes(f.evidence)) hit.evidence.push(`${f.viewport}: ${f.evidence}`);
      continue;
    }
    const item: ReportItem = { check: f.check, severity: f.severity, title, evidence: f.evidence, seenOn: "", url: f.url, screenshot: f.screenshot, confidence: f.confidence };
    const entry = { item, viewports: [f.viewport], page: PAGE_LABEL[f.page], evidence: [f.evidence] };
    if (!hit) open.set(key, entry);
    all.push(entry);
    items.push(item);
  }
  for (const e of all) {
    e.item.seenOn = `${e.page}, ${[...e.viewports].sort().join(" and ")}`;
    if (e.evidence.length > 1) e.item.evidence = [`${e.viewports[0]}: ${e.evidence[0]}`, ...e.evidence.slice(1)].join("  ·  ");
  }
  for (const c of r.checks) {
    if ((c.status === "fix" || c.status === "review") && c.findingIds.length === 0) {
      items.push({ check: c.check, severity: c.status, title: MISSING_TITLE[c.check] ?? `${c.name}: needs attention`, evidence: c.note ?? "", seenOn: missingSeenOn(r, c.check), confidence: 1 });
    }
  }
  const order = { fix: 0, review: 1 } as const;
  const pos = new Map(r.checks.map((c, i) => [c.check, i]));
  return items.sort((a, b) => order[a.severity] - order[b.severity] || pos.get(a.check)! - pos.get(b.check)! || b.confidence - a.confidence);
}

/** Advice that depends on what was seen, not just the check. */
function adviceFor(f: ReportItem): string {
  const info = CHECK_BY_ID[f.check];
  if (f.check === "false_urgency" && (/^(Low-stock|Scarcity)/.test(f.title) || /\b(left|in stock|stock)\b/i.test(f.evidence))) return "Show low-stock labels only when they come from live stock counts, and remove scarcity labels you cannot back with data.";
  if (f.check === "false_urgency" && /viewer or sales counter/.test(f.title)) return "Remove viewer or sales counters unless they show real, live numbers you can back with data.";
  return info.fix;
}

/** The reviewer's reason for agreeing a "review" item is not a dark pattern, if given. */
function resolutionOf(r: ScanResult, f: ReportItem): string | undefined {
  if (f.severity !== "review") return undefined;
  return r.checks.find((c) => c.check === f.check)?.resolution;
}

/** Findings are individual things we saw; checks are the 17 rows. Keep the two counts apart in all wording. */
function findingCounts(r: ScanResult) {
  const items = reportItems(r);
  const fix = items.filter((f) => f.severity === "fix").length;
  return { fix, review: items.length - fix, total: items.length };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function headline(r: ScanResult): string {
  const f = findingCounts(r);
  if (r.error) return "We could not complete this scan";
  if (f.fix) return `${plural(f.fix, "finding", "findings")} to fix before your certificate goes live`;
  if (r.partial) return `Partial scan: ${r.partial.missing.map((k) => (k === "cart" ? "the cart" : `the ${k} page`)).join(" and ")} could not be checked`;
  if (f.review) return `No clear breaches found. ${plural(f.review, "finding needs", "findings need")} a closer look`;
  return "No dark patterns found on the pages we tested";
}

function findingSummary(r: ScanResult): string {
  const f = findingCounts(r);
  const affected = r.counts.fix + r.counts.review;
  if (!f.total) return "No findings on the pages we tested.";
  return `${plural(f.total, "finding", "findings")} (${f.fix} to fix, ${f.review} to review) across ${plural(affected, "check", "checks")}. Each finding has its own page after this summary.`;
}

/** Catalogue entries abbreviate the two instruments; spell them out in the report. */
function legalText(check: CheckResult["check"]): string {
  return CHECK_BY_ID[check].legal
    .replace(/^Guidelines,/, "CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023,")
    .replace(/^Rules (\d)/, "Consumer Protection (E-Commerce) Rules, 2020, as amended in 2026, rule $1")
    .replace(/\.$/, "");
}

/** What a store should keep to show a "review" item is accurate. */
const PROOF: Partial<Record<CheckResult["check"], string>> = {
  false_urgency: "for example, live stock data or the real sale end date",
  prior_price: "a price history showing the lowest price in the 30 days before the discount",
  country_of_origin: "the product's country of origin, which then needs to be shown on the page",
  entity_details: "your legal name, address and customer-care contact, which then need to be shown on the site",
  nagging: "for example, how often the prompt can appear",
};

const METHOD_TAG = { reviewer_test: "Tested by reviewer", store_declaration: "Declared by store", scan: "" } as const;

function pill(c: CheckResult) {
  if (c.applicable === false) return `<span class="pill na">Not applicable</span>`;
  return `<span class="pill ${STATUS_CLS[c.status]}">${STATUS_LABEL[c.status]}</span>`;
}

function checkRow(c: CheckResult, i: number | null, items: ReportItem[]) {
  const mine = items.filter((x) => x.check === c.check);
  const f = mine[0];
  const more = mine.length - 1;
  let what = f
    ? f.title
    : (c.note ?? (c.status === "pass" ? "None seen on the pages we tested." : (CHECK_BY_ID[c.check].publicScanLimit ?? CHECK_BY_ID[c.check].description)));
  if (what.length > 120) what = `${what.slice(0, 117).replace(/\s+\S*$/, "")}…`;
  if (f && more > 0) what += ` (+${more} more)`;
  const tag = c.resolution
    ? `<br><span class="muted" style="font-size:7.5pt">Reviewer agreed: not a dark pattern</span>`
    : c.method && c.method !== "scan" ? `<br><span class="muted" style="font-size:7.5pt">${METHOD_TAG[c.method]}</span>` : "";
  return `<tr>${i === null ? "" : `<td class="n">${i}</td>`}<td>${esc(c.name)}</td><td>${esc(what)}${tag}</td><td class="s">${pill(c)}</td></tr>`;
}

async function imgData(outDir: string, rel?: string): Promise<string | null> {
  if (!rel) return null;
  try {
    const buf = await readFile(join(outDir, rel));
    const type = rel.endsWith(".png") ? "image/png" : "image/jpeg";
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function renderReportHtml(r: ScanResult, outDir: string, o: ReportOptions = {}): Promise<string> {
  const id = reportId(r);
  const scope = scopeText(r);
  const findings = reportItems(r);
  const off = r.sweep ? 1 : 0;
  const total = 3 + off + findings.length + r.checks.filter((c) => c.method === "reviewer_test").length;
  const patterns = r.checks.filter((c) => CHECK_BY_ID[c.check].kind === "pattern");
  const duties = r.checks.filter((c) => CHECK_BY_ID[c.check].kind === "duty");
  const reviewer = r.reviewedBy ?? o.reviewedBy;
  const reviewed = reviewer ? `Findings reviewed by ${esc(reviewer)}.` : "Automated scan. Findings have not yet been reviewed by a person.";
  const manual = r.checks.filter((c) => c.method === "reviewer_test" || c.method === "store_declaration");
  const tested = manual.filter((c) => c.method === "reviewer_test");

  const cover = `
<section class="page cover">
  ${head(r, id, true)}
  <div class="eyebrow">Dark-pattern self-audit report</div>
  <h1>${esc(headline(r))}</h1>
  <div class="store">${esc(r.host)}${o.businessName ? ` &nbsp;·&nbsp; ${esc(o.businessName)}` : ""}</div>
  <div class="scorecard">
    <div class="score"><div class="num">${r.score}</div><div class="of">out of 100</div><div class="band ${r.partial ? "partial" : r.band}">${r.partial ? "Partial scan" : BAND_LABEL[r.band]}</div></div>
    <div>
      <div class="countlabel">Findings, and the 17 checks</div>
      <div class="counts">
        <div class="count fix"><b>${findingCounts(r).fix}</b><span>Findings to fix</span></div>
        <div class="count review"><b>${findingCounts(r).review}</b><span>Findings to review</span></div>
        <div class="count pass"><b>${r.counts.pass}</b><span>Checks passed</span></div>
        <div class="count na"><b>${r.counts.not_checked}</b><span>Checks not covered</span></div>
      </div>
      <div class="countnote">${esc(findingSummary(r))}</div>
    </div>
  </div>
  <dl class="cover-facts">
    <div><dt>Scanned</dt><dd>${istDateTime(r.finishedAt)}</dd></div>
    <div><dt>Pages tested</dt><dd>${scope.count} page loads: ${esc(scope.pages)}; ${scope.devices}</dd></div>
    <div><dt>Rules checked against</dt><dd>CCPA Dark Patterns Guidelines 2023; E-Commerce Rules as amended 2026</dd></div>
  </dl>
  <p class="note">${reviewed} Items marked “Review” need a person to confirm them against the live site.</p>
  ${foot(1, total)}
</section>`;

  const summary = `
<section class="page summary">
  ${head(r, id)}
  <div class="eyebrow">Summary</div>
  <p class="muted" style="margin:0 0 5mm;font-size:9pt">${esc(findingSummary(r))}</p>
  <h2>The 13 dark patterns</h2>
  <table><thead><tr><th>#</th><th>Pattern</th><th>What we found</th><th>Status</th></tr></thead>
  <tbody>${patterns.map((c, i) => checkRow(c, i + 1, findings)).join("")}</tbody></table>
  <h2 class="section-gap">Other duties from 1 Jan 2027</h2>
  <table><thead><tr><th>Check</th><th>What we found</th><th>Status</th></tr></thead>
  <tbody>${duties.map((c) => checkRow(c, null, findings)).join("")}</tbody></table>
  ${foot(2, total)}
</section>`;

  const catalogue = off ? cataloguePage(r, id, total) : "";

  const findingPages = await Promise.all(
    findings.map(async (f, i) => {
      const info = CHECK_BY_ID[f.check];
      const img = await imgData(outDir, f.screenshot);
      const sev = f.severity === "fix" ? "Fix now" : "Review";
      const kept = resolutionOf(r, f);
      return `
<section class="page">
  ${head(r, id)}
  <div class="eyebrow">Finding ${i + 1} of ${findings.length} · ${sev}</div>
  <div class="finding-head"><h2>${esc(f.title)}</h2><span class="pill ${f.severity}">${esc(info.name)}</span></div>
  <div class="shot">
    <div class="bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span>&nbsp; ${esc((f.url ?? r.finalUrl).replace(/^https?:\/\//, "").slice(0, 90))} · scanned ${istDate(r.finishedAt)}</div>
    ${img ? `<img src="${img}" alt="Screenshot for finding ${i + 1}">` : `<div class="none">${f.url ? "No screenshot was captured for this finding. The evidence text below was read from the page." : "This is about something missing from the site, so there is nothing to screenshot. The pages we searched are listed on the last page."}</div>`}
  </div>
  <dl class="kv">
    <div><dt>What we saw</dt><dd>${f.url ? `“${esc(f.evidence.length > 300 ? `${f.evidence.slice(0, 297)}…` : f.evidence)}”` : esc(f.evidence)}</dd><dt>Seen on</dt><dd>${esc(f.seenOn)}</dd></div>
    <div><dt>${info.kind === "duty" ? "What the rule requires" : "What this pattern is"}</dt><dd>${esc(info.description)}</dd><dt>Reference</dt><dd>${id}-${String(i + 1).padStart(2, "0")}</dd></div>
  </dl>
  <div class="rule"><b>Rule.</b> ${esc(legalText(f.check))}.</div>
  ${kept ? `<div class="fixbox"><h3>Reviewer agreed this is not a dark pattern</h3><p>${esc(kept)}</p></div>` : `<div class="fixbox"><h3>${f.severity === "fix" || !f.url ? "How to fix it" : "What to do"}</h3><p>${f.severity === "fix" || !f.url ? esc(adviceFor(f)) : `Check whether this is accurate. If it is, keep a record that proves it (${esc(PROOF[f.check] ?? "for example, screenshots or data behind the claim")}). If it is not: ${esc(adviceFor(f).charAt(0).toLowerCase() + adviceFor(f).slice(1))}`} Then ask for a re-scan; a passed re-scan closes this finding.</p></div>`}
  ${foot(3 + off + i, total)}
</section>`;
    }),
  );

  const evidencePages = await Promise.all(
    tested.map(async (c, i) => {
      const imgs = (await Promise.all((c.evidence ?? []).slice(0, 2).map((e) => imgData(outDir, e)))).filter(Boolean) as string[];
      return `
<section class="page">
  ${head(r, id)}
  <div class="eyebrow">Reviewer check ${i + 1} of ${tested.length}</div>
  <div class="finding-head"><h2>${esc(c.name)}</h2>${pill(c)}</div>
  ${imgs.map((src, k) => `<div class="shot" style="margin-bottom:4mm"><div class="bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span>&nbsp; Evidence ${k + 1} · captured by ${esc(reviewer ?? "reviewer")}</div><img src="${src}" alt="Evidence ${k + 1}" style="max-height:${imgs.length > 1 ? 70 : 120}mm"></div>`).join("")}
  <dl class="kv"><div><dt>What the reviewer did and saw</dt><dd>${esc(c.note ?? "")}</dd></div><div><dt>Rule</dt><dd>${esc(legalText(c.check))}</dd></div></dl>
  ${c.status !== "pass" ? `<div class="fixbox"><h3>How to fix it</h3><p>${esc(CHECK_BY_ID[c.check].fix)}</p></div>` : ""}
  ${foot(3 + off + findings.length + i, total)}
</section>`;
    }),
  );

  const manualTable = manual.length
    ? `<h3 class="section-gap">Checks done by a person or declared by the store</h3>
  <table><thead><tr><th>Check</th><th>How</th><th>Result</th></tr></thead><tbody>
    ${manual.map((c) => `<tr><td>${esc(c.name)}</td><td>${METHOD_TAG[c.method!]}${c.method === "store_declaration" && r.declaredBy ? ` (signed: ${esc(r.declaredBy)})` : ""}. ${esc(c.note ?? "")}</td><td class="s">${pill(c)}</td></tr>`).join("")}
  </tbody></table>`
    : "";
  const notChecked = r.checks.filter((c) => c.status === "not_checked");
  const scopePage = `
<section class="page scope">
  ${head(r, id)}
  <div class="eyebrow">Method, scope and limits</div>
  <h2>How this audit was done</h2>
  <ul class="limits">
    <li>An automated browser visited ${esc(r.finalUrl)} as a first-time shopper on ${scope.devices}, and loaded the ${esc(scope.pages)} pages (${scope.count} page loads).</li>
    <li>Countdown timers were re-read after a few seconds and again in a fresh browser session, to see whether they restart for each visitor.</li>
    <li>One item was added to the cart in the bot's own session to check for added fees and add-ons. No order was placed, and checkout and payment pages are blocked in code.</li>
    ${r.sweep && r.sweep.checked ? `<li>To see how widely each pattern appears, ${r.sweep.checked} product pages spread across the catalogue were also opened on a computer screen (see “Across your catalogue”). They are not listed one by one below.</li>` : ""}
    <li>robots.txt was respected and page loads were spaced out.</li>
    <li>${reviewed}</li>
  </ul>
  ${manualTable}
  <h3 class="section-gap">Not covered</h3>
  <ul class="limits">
    ${notChecked.map((c) => `<li><b>${esc(c.name)}.</b> ${esc(c.note ?? CHECK_BY_ID[c.check].publicScanLimit ?? "Not tested.")}</li>`).join("")}
    <li>Checkout and payment steps, logged-in areas, mobile apps, marketplace listings, emails and ads.</li>
    <li>Offers shown only to logged-in or returning customers.</li>
  </ul>
  <h3 class="section-gap">Pages visited</h3>
  <table><thead><tr><th>Page</th><th>Device</th><th>Address</th><th>Result</th></tr></thead><tbody>
    ${r.pages.map((p) => `<tr><td>${PAGE_LABEL[p.kind]}</td><td>${p.viewport}</td><td style="overflow-wrap:anywhere">${esc(p.url.slice(0, 80))}</td><td>${p.ok ? "Loaded" : esc(p.skippedByRobots ? "Skipped (robots.txt)" : (p.error ?? "Failed").slice(0, 40))}</td></tr>`).join("")}
  </tbody></table>
  <p class="muted section-gap" style="font-size:8.5pt">This report helps the store carry out its own self-audit. It is not legal advice, and NudgeAudit does not certify compliance. NudgeAudit is a private service, not affiliated with, approved or endorsed by the Central Consumer Protection Authority, the Department of Consumer Affairs or any government body. Mapping of checks to the rules: see the Rule line on each finding.</p>
  ${foot(total, total)}
</section>`;

  return markSample(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>NudgeAudit report ${id} · ${esc(r.host)}</title><style>${CSS}</style></head><body>${cover}${summary}${catalogue}${findingPages.join("")}${evidencePages.join("")}${scopePage}</body></html>`,
    o.sample,
  );
}

/**
 * One place that decides what a statement may say, for the certificate and the public verify page.
 * draft: not issuable yet. declares: the store's "does not use any" line may be printed, which
 * needs a final statement with every review item fixed or closed by the reviewer (agrees it is not a dark pattern, with evidence).
 */
export function statementState(r: ScanResult, businessName?: string | null) {
  const open = findingCounts(r).fix;
  const uncovered = r.counts.not_checked;
  const mobile = r.pages.some((p) => p.ok && p.viewport === "mobile");
  const desktop = r.pages.some((p) => p.ok && p.viewport === "desktop");
  const named = !!businessName?.trim();
  const reasons = [
    open ? `${plural(open, "open finding", "open findings")} to fix (needs a passed re-scan)` : "",
    uncovered ? `${plural(uncovered, "check", "checks")} not yet covered (needs the store questionnaire and reviewer tests)` : "",
    !mobile || !desktop ? `${!mobile ? "mobile" : "desktop"} pages not tested (needs a re-scan)` : "",
    !named ? "the store's legal name is missing" : "",
  ].filter(Boolean);
  const draft = reasons.length > 0;
  const review = r.checks.filter((c) => c.status === "review");
  const openReview = review.filter((c) => !c.resolution).length;
  const closed = review.length - openReview;
  const result = draft
    ? `Not yet issuable: ${reasons.join("; ")}.`
    : openReview
      ? `No “fix now” findings. ${plural(openReview, "check has", "checks have")} items not yet cleared by a re-scan or the reviewer, so the statement does not declare the site free of dark patterns.`
      : closed
        ? `No open findings. ${plural(closed, "check had", "checks had")} items that the reviewer examined and agreed are not dark patterns, with reasons in the report.`
        : "No open findings on the pages tested.";
  return { draft, declares: !draft && openReview === 0, reasons, result, openReview, closed };
}

/** Up to 8 categories with an example product for each pattern seen there. */
const CHECK_KINDS = new Set(["struck_price", "no_country_of_origin"]);
const CHECK_NOTE: Record<string, string> = {
  struck_price: "Not a problem by itself. Each old price must be the lowest price of the last 30 days.",
  no_country_of_origin: "A legal duty from 1 January: each product page must state where it was made.",
};

/** Up to 8 rows: a few categories with an example product for each pattern seen there. */
function catTable(sw: NonNullable<ScanResult["sweep"]>): string {
  const withCats = sw.patterns.filter((p) => p.categories?.length && !CHECK_KINDS.has(p.kind));
  if (!withCats.length) return "";
  const per = Math.max(1, Math.floor(6 / withCats.length));
  return `<h3 class="section-gap">Examples by category</h3>
  <table><thead><tr><th>Pattern</th><th>Category</th><th>Example product</th></tr></thead><tbody>
  ${withCats
    .flatMap((p) => p.categories!.slice(0, per).map((c, i) => `<tr><td>${i === 0 ? esc(SWEEP_LABEL[p.kind]) : ""}</td><td>${esc(c.name)}</td><td style="overflow-wrap:anywhere">${esc(c.title || c.url.replace(/^https?:\/\/[^/]+/, "").slice(0, 60))}</td></tr>`))
    .slice(0, 6)
    .join("")}
  </tbody></table>`;
}

function cataloguePage(r: ScanResult, id: string, total: number): string {
  const sw = r.sweep!;
  if (sw.checked < 5) {
    return `
<section class="page">
  ${head(r, id)}
  <div class="eyebrow">Across your catalogue</div>
  <h2>We could not check the rest of your catalogue</h2>
  <p>This audit includes opening product pages from across your categories. We could open only <b>${sw.checked}</b> extra product page${sw.checked === 1 ? "" : "s"}${sw.stoppedEarly ? `. ${esc(sw.stoppedEarly)}` : "."}</p>
  <p>So the findings in this report come from the main pages listed at the end, not from your whole store. To complete it, ask whoever runs your site or its security service to allow the NudgeAudit bot (details at nudgeaudit.in/bot), then tell us and we will run the catalogue check again at no extra cost.</p>
  ${foot(3, total)}
</section>`;
  }
  const size = sw.catalogueSize == null ? "an unknown number of products" : `${sw.catalogueSize.toLocaleString("en-IN")}${sw.catalogueAtLeast ? " or more" : ""} products`;
  const seen = (p: (typeof sw.patterns)[number]) =>
    `${p.products} of ${sw.checked} products${sw.categoryTotal && p.categories ? `<br><span class="muted">${p.categories.length} of ${sw.categoriesChecked} categories</span>` : ""}`;
  const patterns = sw.patterns.filter((p) => !CHECK_KINDS.has(p.kind));
  const checks = sw.patterns.filter((p) => CHECK_KINDS.has(p.kind));
  const rows = patterns.length
    ? patterns
        .map(
          (p) =>
            `<tr><td><b>${esc(SWEEP_LABEL[p.kind])}</b></td><td>${seen(p)}</td><td>${p.sample ? `“${esc(p.sample)}”` : "—"}</td><td style="overflow-wrap:anywhere">${p.sources.length ? esc(p.sources.join(", ")) : "Your theme or an app (check your store admin)"}</td></tr>`,
        )
        .join("")
    : `<tr><td colspan="4">No urgency or scarcity pattern appeared on the product pages we opened.</td></tr>`;
  const checkRows = checks.length
    ? `<h3 class="section-gap">Also to check on product pages</h3>
  <table><thead><tr><th>Item</th><th>Products where seen</th><th>Why it matters</th></tr></thead><tbody>
  ${checks.map((p) => `<tr><td><b>${esc(SWEEP_LABEL[p.kind])}</b></td><td>${seen(p)}</td><td>${esc(CHECK_NOTE[p.kind] ?? "")}</td></tr>`).join("")}
  </tbody></table>`
    : "";
  const extra = sw.checked > (sw.categoriesChecked ?? 0) && sw.categoryTotal ? ", plus others spread across the catalogue" : "";
  const how = sw.categoryTotal
    ? `, one from each of ${sw.categoriesChecked} categories chosen from across your ${sw.categoryTotal}${extra}`
    : " spread across the whole catalogue";
  return `
<section class="page">
  ${head(r, id)}
  <div class="eyebrow">Across your catalogue</div>
  <h2>How widely each pattern appears on product pages</h2>
  <p>Your store lists ${esc(size)}${sw.categoryTotal ? ` in ${sw.categoryTotal} categories` : ""}. Besides the main scan, we opened <b>${sw.checked}</b> product pages${how}${sw.failed ? ` (${sw.failed} more did not load)` : ""}.${sw.stoppedEarly ? ` ${esc(sw.stoppedEarly)}` : ""}</p>
  <table><thead><tr><th>Pattern</th><th>Products where seen</th><th>Example wording</th><th>Likely source</th></tr></thead><tbody>${rows}</tbody></table>
  ${catTable(sw)}
  ${checkRows}
  <p class="muted" style="font-size:8pt;margin-top:3mm">Product pages only; cart and other findings have their own pages. Counts cover the pages we opened. A source is named only for a known urgency app; otherwise check your store admin. Turning off one app or setting usually fixes every page.</p>
  ${foot(3, total)}
</section>`;
}

export function renderCertificateHtml(r: ScanResult, o: ReportOptions = {}): string {
  const id = reportId(r);
  const scope = scopeText(r);
  const { draft, declares, result } = statementState(r, o.businessName);
  const reviewer = r.reviewedBy ?? o.reviewedBy;
  const site = (o.siteUrl ?? "https://nudgeaudit.in").replace(/\/$/, "");
  const owner = o.businessName ? esc(o.businessName) : "The owner of this store";
  const checkout = r.checkoutDeclared ? "Checkout: the store's signed answer that it adds nothing not shown in the cart; not tested by NudgeAudit. Payment not tested." : "Checkout and payment not tested.";
  return markSample(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Self-audit statement ${id} · ${esc(r.host)}</title><style>${CSS}
.cert { border: 1px solid var(--line); border-radius: 5mm; padding: 7mm 9mm; position: relative; margin-top: 6mm; }
.cert dl { display: grid; grid-template-columns: 44mm 1fr; gap: 1.8mm 6mm; font-size: 9.5pt; margin: 5mm 0 0; }
.cert dt { color: var(--muted); }
.cert dd { margin: 0; }
.sign { display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; margin-top: 7mm; font-size: 9pt; color: var(--muted); }
.sign div { border-top: 1px solid var(--ink); padding-top: 2mm; }
.wm { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
.wm span { transform: rotate(-28deg); font-size: 70pt; font-weight: 800; letter-spacing: .1em; color: rgba(180,83,9,.08); }
</style></head><body>
<section class="page">
  ${draft ? '<div class="draft">DRAFT · NOT YET ISSUABLE</div><div class="wm"><span>DRAFT</span></div>' : ""}
  ${head(r, id)}
  <div class="eyebrow">Dark-pattern self-audit statement</div>
  <h1 style="font-size:20pt">${esc(r.host)}</h1>
  <p class="muted" style="margin:0">Statement ${id}</p>
  <p style="margin:3mm 0 0;font-size:9.5pt;font-weight:600">Self-declaration by the store. Not issued, approved or endorsed by any government authority.</p>
  <div class="cert">
    <p style="max-width:150mm;margin:0;font-size:10.5pt">${owner} declares that it has carried out its own self-audit of ${esc(r.host)} for the dark patterns listed in Annexure 1 of the CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023, as Rule 4(15) of the Consumer Protection (E-Commerce) Rules, 2020 (as amended in 2026) requires. NudgeAudit supplied the evidence; it did not certify the result.</p>
    ${!declares ? "" : `<p style="max-width:150mm;margin:3mm 0 0;font-size:10.5pt;font-weight:600">Based on this self-audit, ${owner} declares that, on the audit date, ${esc(r.host)} does not use any of the dark patterns listed in Annexure 1, for the scope below.</p>`}
    <dl>
      <dt>Audit date</dt><dd>${istDate(r.finishedAt)}</dd>
      <dt>Scope</dt><dd>Website ${esc(r.host)}: ${esc(scope.pages)} pages; ${scope.devices}. ${checkout}</dd>
      <dt>Method</dt><dd>Automated shopper walk-through with screenshot evidence; 13 patterns plus 4 related duties. ${reviewer ? `Reviewed by ${esc(reviewer)}.` : "Not yet reviewed by a person."}${r.declaredBy ? ` Store questionnaire signed by ${esc(r.declaredBy)}.` : ""}</dd>
      <dt>Result</dt><dd>${esc(result)}</dd>
      <dt>Verify</dt><dd>${esc(site.replace(/^https?:\/\//, ""))}/v/${id} (valid only for this website and date; check its current status here)</dd>
      <dt>Next audit due</dt><dd>${nextYear(r.finishedAt)}</dd>
    </dl>
    <div class="sign"><div>Signed for the store (name, designation)</div><div>Date</div></div>
  </div>
  <h3 class="section-gap">What this statement does and does not say</h3>
  <ul class="limits">
    <li>It is the store's own declaration about its self-audit, with evidence gathered by NudgeAudit on the date above, for the pages and devices listed. The store is responsible for its accuracy.</li>
    <li>It does not cover mobile apps, marketplace listings, emails, ads, logged-in areas, or payment steps.${r.checkoutDeclared ? " Checkout is covered only by the store's own signed answer." : " It does not cover checkout."}</li>
    <li>It is not legal advice, a government certification, or a guarantee of compliance. NudgeAudit is a private service, not affiliated with, approved or endorsed by the CCPA or any government body.</li>
  </ul>
  ${foot(1, 1)}
</section></body></html>`, o.sample);
}

/** What the public verify page shows for a delivered statement. Stored with the audit at delivery. */
export interface StatementSummary {
  reportId: string;
  host: string;
  auditDate: string;
  pages: string;
  devices: string;
  draft: boolean;
  result: string;
  reviewed: boolean;
}

export function statementSummary(r: ScanResult, businessName?: string | null): StatementSummary {
  const scope = scopeText(r);
  const st = statementState(r, businessName);
  const draft = st.draft;
  const result = draft ? st.reasons.join("; ") : st.result;
  return { reportId: reportId(r), host: r.host, auditDate: r.finishedAt, pages: scope.pages, devices: scope.devices, draft, result, reviewed: !!r.reviewedBy };
}

export type BadgeState = "expired" | "withdrawn";

export function renderBadgeSvg(r: ScanResult): string {
  return badgeSvg(r.finishedAt, r.counts.fix === 0 && r.counts.not_checked === 0);
}

/** The live badge served from the verify page, which changes when a statement expires or is withdrawn. */
export function renderStatusBadgeSvg(sum: StatementSummary, state?: BadgeState): string {
  return badgeSvg(sum.auditDate, !sum.draft, state);
}

function badgeSvg(finishedAt: string, complete: boolean, state?: BadgeState): string {
  const date = istDate(finishedAt);
  const done = !state && complete;
  const line2 = state === "expired" ? `Expired · audited ${date}` : state === "withdrawn" ? "Withdrawn" : done ? `Completed ${date}` : `In progress · scanned ${date}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 272 72" width="272" height="72" role="img" aria-label="Dark-pattern self-audit, self-declared by the store, ${esc(line2)}. Not a government certification. Verify with NudgeAudit.">
  <rect x="0.75" y="0.75" width="270.5" height="70.5" rx="14" fill="#FFFFFF" stroke="#D5DDE3" stroke-width="1.5"/>
  <g transform="translate(12 12) scale(0.75)">
    <rect x="0" y="0" width="64" height="64" rx="14" fill="#0B1F33"/>
    <circle cx="28" cy="28" r="15" fill="none" stroke="#2EC4A6" stroke-width="5"/>
    <line x1="39" y1="39" x2="50" y2="50" stroke="#2EC4A6" stroke-width="6" stroke-linecap="round"/>
    <path d="M21 28.5 L26 33.5 L35.5 23" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
  <g font-family="Inter, 'Helvetica Neue', Arial, sans-serif">
    <text x="72" y="27" font-size="13.5" font-weight="700" fill="#0B1F33">Dark-pattern self-audit</text>
    <text x="72" y="44" font-size="11.5" font-weight="500" fill="${done ? "#0E8F7E" : "#B45309"}">${esc(line2)}</text>
    <text x="72" y="59" font-size="10" fill="#5B6B78">Self-declared by the store · Verify ›</text>
  </g>
</svg>
`;
}

async function toPdf(browser: Browser, html: string, file: string) {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    // Block all network: the HTML is self-contained (images are data URIs).
    await page.route("**/*", (route) => (route.request().url().startsWith("data:") ? route.continue() : route.abort()));
    await page.setContent(html, { waitUntil: "load" });
    await page.pdf({ path: file, format: "A4", printBackground: true, preferCSSPageSize: true });
  } finally {
    await ctx.close();
  }
}

/** Writes report.html/pdf, certificate.html/pdf and badge.svg next to result.json. */
export async function writeAuditFiles(r: ScanResult, outDir: string, browser: Browser, o: ReportOptions = {}): Promise<ReportFiles> {
  if (r.error) throw new Error(`Scan did not complete (${r.error}); refusing to write a report.`);
  const files: ReportFiles = {
    reportHtml: join(outDir, "report.html"),
    reportPdf: join(outDir, "report.pdf"),
    certificateHtml: join(outDir, "certificate.html"),
    certificatePdf: join(outDir, "certificate.pdf"),
    badgeSvg: join(outDir, "badge.svg"),
    reportId: reportId(r),
  };
  const report = await renderReportHtml(r, outDir, o);
  const cert = renderCertificateHtml(r, o);
  await writeFile(files.reportHtml, report);
  await writeFile(files.certificateHtml, cert);
  await writeFile(files.badgeSvg, renderBadgeSvg(r));
  await toPdf(browser, report, files.reportPdf);
  await toPdf(browser, cert, files.certificatePdf);
  return files;
}

