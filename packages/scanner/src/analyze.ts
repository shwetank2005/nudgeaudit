import { CATALOGUE } from "./catalogue.js";
import type { Signals } from "./detectors/signals.js";
import { parseCountdownSeconds, type TimerVerdict } from "./timer.js";
import type { CheckId, CheckResult, Finding, PageKind, ScanResult, Severity, Viewport } from "./types.js";

/** A finding before it has an id and a screenshot. `mark` points at the element to capture. */
export interface DraftFinding {
  check: CheckId;
  severity: Severity;
  title: string;
  evidence: string;
  confidence: number;
  mark?: string;
  /** Needs the pop-up on screen, so capture before pop-ups are dismissed. */
  modal?: boolean;
  /** Findings with the same key are one finding, however the text differs (e.g. one timer seen on several pages). */
  dedupe?: string;
  /** For pop-ups with no way out: the scan presses Escape and downgrades the finding if that closes it. */
  escapeTest?: string;
}

export interface PageContext {
  page: PageKind;
  viewport: Viewport;
  url: string;
}

const PAGE_NAME: Record<PageKind, string> = {
  home: "home page",
  collection: "collection page",
  product: "product page",
  cart: "cart",
};

const ADDON = /\b(insurance|protect(ion)?|donat(e|ion)|tip\b|warranty|priority (processing|dispatch|shipping)|express (delivery|shipping)|shipping protection|carbon|green ?shipping|plant a tree|add[- ]on|extended)\b/i;
const MARKETING = /\b(newsletter|offers?|marketing|promotion(al)?|whatsapp|sms|updates|subscribe to (our )?(emails?|news)|email me|text me|notify me|exclusive deals|communications?)\b/i;
const SUBSCRIPTION = /\b(subscribe (and|&) save|subscription|deliver(ed)? every|auto[- ]?(renew|ship|replenish)|repeat (order|delivery)|every \d+ (days|weeks|months))\b/i;
const BENIGN = /\b((use|apply|redeem)\b[^.]{0,30}?[\w-]*(coins?|points|wallet|credits?|rewards?|cashback|store credit)|remember me|keep me (signed|logged) in|same as (shipping|billing)|use (this|my) address|default address|save (this )?(address|information) for next time|one[- ]time purchase|buy once)\b/i;
const TERMS = /\b(agree|accept)\b.*\b(terms|conditions|privacy|policy)\b/i;

// Gift wrap is named in the Guidelines' carve-out for disclosed fees, so a pre-ticked one is only "review".
const GIFT_WRAP = /\bgift ?(wrap|wrapping|box|message)\b/i;

export type PreCheckedClass = "addon" | "giftwrap" | "marketing" | "subscription" | "terms" | "benign" | "other";

export function classifyPreChecked(label: string): PreCheckedClass {
  if (BENIGN.test(label)) return "benign";
  if (SUBSCRIPTION.test(label)) return "subscription";
  if (ADDON.test(label)) return "addon";
  if (GIFT_WRAP.test(label)) return "giftwrap";
  if (MARKETING.test(label)) return "marketing";
  if (TERMS.test(label)) return "terms";
  return "other";
}

const FORCED = /\b(sign ?up|log ?in|login|sign in|register|create an account|download (the|our) app|install (the|our) app|enter (your )?(mobile|phone|whatsapp|email)|verify (your )?(mobile|phone|number))\b[^.]{0,60}\b(to (continue|view|see|unlock|shop|browse|access|proceed|buy|order|purchase)|before you (shop|continue|browse|buy))\b/i;

/** Page text (not a pop-up) that gates prices or buying behind sign-up or an app. */
export const FORCED_TEXT = /\b((log ?in|login|sign ?in|sign ?up|register)\s+to\s+(see|view|unlock)\s+(the\s+)?(price|prices)|(buy|order|purchase|shop|ordering|checkout)\s+(is\s+)?(only|exclusively)\s+(available\s+)?on\s+(our|the)\s+app|download\s+(the|our)\s+app\s+to\s+(buy|order|purchase|continue))\b/i;
const MARKETING_POPUP = /\b(\d+\s?% off|discount|coupon|code|offer|unlock|sign ?up|subscribe|join|newsletter|first order|spin|win)\b/i;

const COUNTDOWN_WORDS = /\b(left|remaining|reserved|expires?|ends?|ending|hurry|checkout)\b/i;

function cap(s: string, n = 140): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

export function findingsFromSignals(
  sig: Signals,
  ctx: PageContext,
  timerVerdicts: Record<string, TimerVerdict> = {},
): DraftFinding[] {
  const where = PAGE_NAME[ctx.page];
  const out: DraftFinding[] = [];

  // False urgency: viewer/sales counters and hurry copy.
  for (const u of sig.urgency) {
    if (u.kind === "social_proof_counter") {
      out.push({
        check: "false_urgency",
        severity: "fix",
        title: `A live viewer or sales counter on the ${where} pushes buyers to act now`,
        evidence: cap(u.text),
        confidence: 0.85,
        mark: u.mark,
      });
    } else {
      out.push({
        check: "false_urgency",
        severity: "review",
        title: `Urgency wording on the ${where}; confirm the deadline or stock claim is true`,
        evidence: cap(u.text),
        confidence: 0.45,
        mark: u.mark,
        dedupe: "false_urgency|hurry",
      });
    }
  }

  // False urgency: countdown timers. A ticking timer is flagged for review; a reset is confirmed in scan.ts.
  for (const t of sig.timers) {
    const v = timerVerdicts[t.mark] ?? "unknown";
    if (parseCountdownSeconds(t.text) === 0) continue; // expired: shows 00:00:00 to everyone
    // A static number is usually a date or a phone number, unless it says time is running out.
    if (v === "static" && !(COUNTDOWN_WORDS.test(t.text) && parseCountdownSeconds(t.text) != null)) continue;
    out.push({
      check: "false_urgency",
      severity: "review",
      title:
        v === "static"
          ? `A countdown on the ${where} shows time running out but does not move; confirm the deadline is real`
          : `Countdown timer on the ${where}; it must match a real sale end time`,
      evidence: cap(t.text),
      confidence: v === "ticking" ? 0.75 : 0.45,
      mark: t.mark,
      // One countdown per page type: a sale timer on the collection page must not hide a cart timer.
      dedupe: `false_urgency|countdown|${ctx.page}`,
    });
  }

  // False scarcity is part of false urgency in the 2023 Guidelines.
  for (const s of sig.scarcity.slice(0, 2)) {
    out.push({
      dedupe: "false_urgency|scarcity",
      check: "false_urgency",
      severity: "review",
      title: /voucher|coupon|gift card/i.test(s.text)
        ? `Scarcity label on gift-voucher or coupon offers on the ${where}; confirm it is real`
        : `Low-stock message on the ${where}; confirm it reflects real inventory`,
      evidence: cap(s.text),
      confidence: 0.5,
      mark: s.mark,
    });
  }

  for (const c of sig.confirmShaming) {
    out.push({
      check: "confirm_shaming",
      severity: "fix",
      title: `A decline button on the ${where} uses guilt-tripping wording`,
      evidence: cap(c.text),
      confidence: 0.85,
      mark: c.mark,
      modal: true,
    });
  }

  for (const p of sig.preChecked) {
    const cls = classifyPreChecked(p.text);
    if (cls === "benign") continue;
    if (p.inputType === "radio" && cls !== "subscription") continue; // a radio group always has one selected
    if (cls === "addon") {
      out.push({
        check: "basket_sneaking",
        severity: "fix",
        title: `A paid add-on is pre-selected on the ${where}`,
        evidence: cap(p.text),
        confidence: 0.85,
        mark: p.mark,
      });
    } else if (cls === "giftwrap") {
      out.push({
        check: "basket_sneaking",
        severity: "review",
        title: `Gift wrap is pre-selected on the ${where}; confirm it is free or clearly opt-in`,
        evidence: cap(p.text),
        confidence: 0.5,
        mark: p.mark,
      });
    } else if (cls === "subscription") {
      // Annexure 1, basket sneaking, illustration (b): a subscription added to a one-time purchase.
      out.push({
        check: "basket_sneaking",
        severity: p.inputType === "radio" ? "review" : "fix",
        title: `A subscription is selected by default instead of a one-time purchase on the ${where}`,
        evidence: cap(p.text),
        confidence: 0.7,
        mark: p.mark,
      });
    } else if (cls === "marketing") {
      // Not an Annexure 1 illustration; reported as review under interface interference.
      out.push({
        check: "interface_interference",
        severity: "review",
        title: `A marketing consent box is pre-ticked on the ${where}`,
        evidence: cap(p.text),
        confidence: 0.6,
        mark: p.mark,
      });
    } else if (cls === "terms") {
      out.push({
        check: "interface_interference",
        severity: "review",
        title: `A terms or consent box is pre-ticked on the ${where}`,
        evidence: cap(p.text),
        confidence: 0.4,
        mark: p.mark,
      });
    } else if (p.text.length > 6) {
      out.push({
        check: "interface_interference",
        severity: "review",
        title: `A checkbox is pre-ticked on the ${where}`,
        evidence: cap(p.text),
        confidence: 0.3,
        mark: p.mark,
      });
    }
  }

  for (const f of sig.forcedText ?? []) {
    out.push({
      check: "forced_action",
      severity: "review",
      title: `The ${where} asks visitors to sign up or use the app before they can see prices or buy`,
      evidence: cap(f.text),
      confidence: 0.6,
      mark: f.mark,
    });
  }

  if ((sig.notificationRequests ?? 0) > 0) {
    // Annexure 1, nagging: repeated requests for notification permission.
    out.push({
      check: "nagging",
      severity: "review",
      title: `The ${where} asks for notification permission as soon as it loads`,
      evidence: `Notification permission requested ${sig.notificationRequests} time(s) without any click`,
      confidence: 0.5,
    });
  }

  for (const t of sig.trickQuestions) {
    out.push({
      check: "trick_question",
      severity: "review",
      title: `A checkbox on the ${where} uses double negatives`,
      evidence: cap(t.text),
      confidence: 0.55,
      mark: t.mark,
    });
  }

  for (const m of sig.modals) {
    if (FORCED.test(m.text)) {
      out.push({
        check: "forced_action",
        severity: m.closeMark ? "review" : "fix",
        title: m.closeMark
          ? `A pop-up on the ${where} asks visitors to sign up or share a number to continue`
          : `A pop-up on the ${where} blocks browsing until the visitor signs up`,
        evidence: cap(m.text),
        confidence: m.closeMark ? 0.55 : 0.8,
        mark: m.mark,
        modal: true,
      });
    }
    // Only a pop-up that covers the middle of the screen and offers nothing but "share your
    // details / sign up / install" counts. Choosers, consent answers, "Continue in web" and
    // "Go back" are all ways out. The scan then tries Escape before calling it a "fix".
    // A message with nothing to press (a coupon toast such as "₹250 saved") is not a sign-up wall.
    const asks = m.asksContact || m.hasCommit !== false;
    if (!m.closeMark && !m.otherExitMark && m.blocksCenter !== false && asks) {
      out.push({
        check: "interface_interference",
        severity: "fix",
        title: `A pop-up on the ${where} has no way to close it except signing up or sharing details`,
        evidence: cap(m.text),
        confidence: 0.7,
        mark: m.mark,
        modal: true,
        escapeTest: m.mark,
      });
    } else if (m.closeMark && m.closeSize && m.closeSize.w < 20 && m.closeSize.h < 20) {
      out.push({
        check: "interface_interference",
        severity: "review",
        title: `The close button on a ${where} pop-up is very small (${m.closeSize.w}×${m.closeSize.h} px)`,
        evidence: cap(m.text),
        confidence: 0.5,
        mark: m.closeMark,
        modal: true,
      });
    }
  }

  for (const s of sig.sponsored) {
    if (s.fontSize < 10) {
      out.push({
        check: "disguised_advertisement",
        severity: "review",
        title: `A sponsored label on the ${where} is printed in a very small size (${s.fontSize}px)`,
        evidence: s.text,
        confidence: 0.4,
        mark: s.mark,
      });
    }
  }

  for (const m of sig.malware) {
    out.push({
      check: "rogue_malware",
      severity: "fix",
      title: `A fake security warning appears on the ${where}`,
      evidence: cap(m.text),
      confidence: 0.8,
      mark: m.mark,
      modal: true,
    });
  }

  const struck = sig.struckPrices[0];
  if (struck) {
    out.push({
      check: "prior_price",
      severity: "review",
      title: `Struck-through prices on the ${where}; each must match the lowest price of the last 30 days`,
      evidence: sig.struckPrices.map((s) => s.text).slice(0, 3).join(" · "),
      confidence: 0.35,
      mark: struck.mark,
    });
  }

  return out;
}

/** Is a pop-up a marketing pop-up (as opposed to a cookie banner or a cart drawer)? */
export function isMarketingPopup(text: string): boolean {
  return MARKETING_POPUP.test(text) && !/\bcookies?\b/i.test(text);
}

/** A stable signature to tell whether the same pop-up came back. */
export function popupSignature(text: string): string {
  return text.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").slice(0, 80);
}

/** Offer copy that mentions a fee ("Pay online, save the COD fee", "Use code X for free COD") is not a fee line. */
const FEE_PROMO = /\b(coupon|code|% off|₹\s?\d+\s*off|discount|save|saving|prepaid|pay online|free|waived?|no\s+(extra\s+)?(cod|convenience|platform|handling)\s+(fee|charge)s?|avoid)\b/i;

/** Fee lines on the cart that the product page never mentioned = drip pricing. */
/**
 * A policy note about a fee for an optional choice ("A COD handling fee of ₹100 will be applied at checkout"),
 * not a charge already added to the cart. Worth a look, not a "fix": the buyer is told before choosing COD.
 */
export const OPTIONAL_FEE_NOTE =
  /\b(cod|cash on delivery)\b[^.]{0,120}\b(will be (applied|charged|added|levied)|is applicable|applies|if you (choose|select|opt)|on orders (above|below|over|under))\b|\b(if you (choose|select|opt for)|for)\s+(cod|cash on delivery)\b/i;

export function dripPricing(cartFees: { mark: string; text: string }[], productText: string | null): DraftFinding[] {
  const out: DraftFinding[] = [];
  for (const f of cartFees.filter((x) => !FEE_PROMO.test(x.text)).slice(0, 2)) {
    if (OPTIONAL_FEE_NOTE.test(f.text)) {
      out.push({
        check: "drip_pricing",
        severity: "review",
        title: "The cart notes a fee for cash on delivery; check it is shown before the buyer chooses that option",
        evidence: cap(f.text),
        confidence: 0.3,
        mark: f.mark,
      });
      continue;
    }
    const name = f.text.match(/\b(platform|convenience|handling|packaging|processing|service|payment|gateway|cod|cash on delivery|small cart|surge|order processing)\s+(fee|fees|charge|charges)\b/i)?.[0];
    const disclosed = name && productText ? productText.toLowerCase().includes(name.toLowerCase()) : false;
    out.push({
      check: "drip_pricing",
      severity: disclosed ? "review" : "fix",
      title: disclosed
        ? `The cart adds a ${name ?? "fee"}; it is mentioned on the product page, confirm it is shown with the price`
        : `The cart adds a ${name ?? "fee"} that the product page does not show`,
      evidence: cap(f.text),
      confidence: disclosed ? 0.4 : 0.75,
      mark: f.mark,
    });
  }
  return out;
}

export interface Coverage {
  pages: Set<PageKind>;
  grievanceFound: boolean;
  /** A grievances section with a contact but no named officer ("Grievances and Redressal"). */
  grievanceWeak?: boolean;
  countryOfOriginFound: boolean;
  /** Rule 4(2): legal name, geographic address and customer-care contact. */
  entity: { legalName: boolean; address: boolean; contact: boolean };
  addedToCart: boolean;
  modalsSeen: number;
  /** A countdown was seen, but the second-visitor (mobile) visit to that page failed, so a reset could not be tested. */
  timerRepeatMissed?: boolean;
}

/** Turns findings plus what we managed to visit into the check table (13 patterns + 4 duties). */
export function buildChecks(findings: Finding[], cov: Coverage): CheckResult[] {
  return CATALOGUE.map((info) => {
    const mine = findings.filter((f) => f.check === info.id);
    const ids = mine.map((f) => f.id);
    if (mine.some((f) => f.severity === "fix")) return { check: info.id, name: info.name, status: "fix", findingIds: ids };
    if (mine.length) return { check: info.id, name: info.name, status: "review", findingIds: ids };

    const notChecked = (note: string): CheckResult => ({ check: info.id, name: info.name, status: "not_checked", note, findingIds: [] });
    const pass = (note?: string): CheckResult => ({ check: info.id, name: info.name, status: "pass", note, findingIds: [] });

    switch (info.id) {
      case "bait_and_switch":
      case "saas_billing":
        return notChecked(info.publicScanLimit ?? "Not checkable from public pages.");
      case "rogue_malware":
        return pass("No fake security warnings seen. Downloads are not tested.");
      case "basket_sneaking":
      case "drip_pricing":
        return cov.pages.has("cart") && cov.addedToCart
          ? pass("Checked the cart after adding one item.")
          : notChecked("The cart was not reached in this scan.");
      case "subscription_trap":
        return notChecked(info.publicScanLimit ?? "Cancellation flows sit behind a login.");
      case "entity_details": {
        const missing = [!cov.entity.legalName && "legal name", !cov.entity.address && "postal address", !cov.entity.contact && "customer-care contact"].filter(Boolean);
        return missing.length
          ? { check: info.id, name: info.name, status: "review", note: `Could not find the ${missing.join(", ")} on the pages we visited.`, findingIds: [] }
          : pass("Legal name, address and customer-care contact found.");
      }
      case "false_urgency":
        return cov.timerRepeatMissed
          ? notChecked("A countdown was seen, but the repeat visit needed to test whether it restarts was blocked by the site.")
          : pass();
      case "nagging":
        return cov.modalsSeen > 0 ? pass("Pop-ups did not return after being closed.") : pass("No repeated pop-ups seen.");
      case "grievance_officer":
        if (cov.grievanceFound) return pass("A grievance officer or grievance link was found.");
        if (cov.grievanceWeak)
          return { check: info.id, name: info.name, status: "review", note: "A grievances section was found, but it does not name a grievance officer.", findingIds: [] };
        return { check: info.id, name: info.name, status: "fix", note: "No grievance officer details found on the pages we visited.", findingIds: [] };
      case "country_of_origin":
        if (!cov.pages.has("product")) return notChecked("No product page was reached.");
        return cov.countryOfOriginFound
          ? pass("Country of origin is stated on the product page.")
          : { check: info.id, name: info.name, status: "review", note: "The product page we visited does not state a country of origin.", findingIds: [] };
      default:
        return pass();
    }
  });
}

const WEIGHT = { fix: 15, review: 5, pass: 0, not_checked: 0 } as const;

export function scoreChecks(checks: CheckResult[]): Pick<ScanResult, "score" | "band" | "counts"> {
  const counts = { fix: 0, review: 0, pass: 0, not_checked: 0 };
  let score = 100;
  for (const c of checks) {
    counts[c.status]++;
    score -= WEIGHT[c.status];
  }
  score = Math.max(0, score);
  const band = score >= 80 ? "low_risk" : score >= 50 ? "needs_attention" : "high_risk";
  return { score, band, counts };
}

/** Same check and same wording (numbers ignored) = same finding, even across pages and viewports. */
export function dedupeKey(f: { check: CheckId; evidence: string; dedupe?: string }): string {
  if (f.dedupe) return f.dedupe;
  return `${f.check}|${f.evidence.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").slice(0, 60)}`;
}

export function rankFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === "fix" ? -1 : 1;
    return b.confidence - a.confidence;
  });
}

// ---- Discovery helpers (pure, so they can be unit-tested) -------------------

/** Text that names a grievance contact. Stores word it many ways, or just publish grievance@brand.in. */
export const GRIEVANCE_TEXT =
  /grievance\s*(officer|redressal|redress|addressal|cell|contact|handling|mechanism)|for\s+(any\s+)?grievances?\b|nodal\s+officer|\bgrievances?[\w.+-]*@[\w-]+\.[\w.]+/i;

/** A grievances section that may not name an officer. Weaker than GRIEVANCE_TEXT, so it only earns a review. */
export const GRIEVANCE_WEAK = /grievances?\s+(and|&)\s+(redressal|complaints?)|redressal\s+of\s+(customer\s+)?grievances?|complaints?\s+(and|&)\s+grievances?/i;

/** A store that is not open yet: Shopify password page or a bare "coming soon" page. Nothing to score. */
export function looksLikeClosedStore(url: string, title: string, text: string): boolean {
  let path = "";
  try {
    path = new URL(url).pathname;
  } catch {
    /* ignore */
  }
  if (/^\/password\/?$/.test(path)) return true;
  if (text.length > 2500) return false;
  return /\b(coming soon|launching soon|opening soon|under construction|store (is )?(closed|unavailable)|enter (the )?(store )?password|opening shortly|we('|’)?re launching)\b/i.test(`${title} ${text}`);
}

/** Words that, next to a PIN code, mark a postal address. Keep in step with detectors/inpage.js. */
export const ADDRESS_WORDS =
  /\b(india|road|rd\.?|street|st\.|nagar|sector|floor|plot|marg|lane|colony|layout|vihar|phase|enclave|block|tower|building|bldg|complex|estate|park|bazaar?|chowk|cross|main|ward|district|taluk|mumbai|delhi|bengaluru|bangalore|gurugram|gurgaon|noida|pune|hyderabad|chennai|kolkata|jaipur|ahmedabad|surat|lucknow|indore|kochi|chandigarh|karnataka|maharashtra|haryana|gujarat|tamil nadu|telangana|kerala|uttar pradesh|west bengal|rajasthan|punjab|madhya pradesh|odisha|bihar|assam|goa)\b/i;

/** Rule 4(2) details in a page's text. Keep in step with the entity block in detectors/inpage.js. */
export function entityFromText(t: string): { legalName: boolean; address: boolean; contact: boolean } {
  return {
    legalName:
      /(private\s+limited|pvt\.?\s*ltd|\bllp\b)/i.test(t) ||
      /\b[A-Z][\w&'-]+\s+(Limited|Ltd\.?|LIMITED|LTD\.?)(?=\s*($|[\n,.;)|©]|\s+(CIN|GST|All rights|\d)))/m.test(t),
    address: /\b[1-9]\d{2}\s?\d{3}\b/.test(t) && ADDRESS_WORDS.test(t),
    contact: /(\+91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b|\b1800[\s-]?\d{3}[\s-]?\d{4}\b|[\w.+-]+@[\w-]+\.[\w.]+/.test(t),
  };
}

/** Visible-ish text of an HTML document fetched without a browser (tags, scripts and styles removed). */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d|section|footer)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&#64;|&commat;/g, "@")
    .replace(/[ \t]+/g, " ");
}

/**
 * Pages most likely to name a grievance officer come first: a grievance page,
 * then contact, privacy, terms, other policies, about.
 */
export function grievanceCandidates(links: string[], max = 6): string[] {
  const rank = (u: string): number => {
    const p = new URL(u).pathname.toLowerCase();
    if (/grievance/.test(p)) return 0;
    if (/contact/.test(p) && !/bulk|wholesale|b2b/.test(p)) return 1;
    if (/privacy/.test(p)) return 2;
    if (/terms|conditions|legal/.test(p)) return 3;
    if (/polic/.test(p)) return 4;
    if (/about/.test(p)) return 5;
    return 99;
  };
  return [...new Set(links)]
    .map((u) => ({ u, r: rank(u) }))
    .filter((x) => x.r < 99)
    .sort((a, b) => a.r - b.r)
    .slice(0, max)
    .map((x) => x.u);
}

const NOT_A_PRODUCT = /^\/(index|home|default|about(-?us)?|contact(-?us)?|careers?|terms|privacy|faqs?|blog|news|partners?|services?|sitemap)(\.[a-z]+)?\/?$/i;

/** Rules out pages that the loose ".html" pattern would otherwise take for a product page. */
export function couldBeProductPath(pathname: string): boolean {
  if (pathname === "/" || NOT_A_PRODUCT.test(pathname)) return false;
  return !/\/(collections?|category|categories|blogs?|pages?)\//i.test(pathname);
}

/**
 * A landing page on the bare domain that links out to shop.brand.in (or store., buy.)
 * and has almost nothing of its own: the store is on the subdomain.
 */
export function storeSubdomain(sameSiteLinks: string[], siblingLinks: string[]): string | null {
  if (sameSiteLinks.length > 8) return null;
  return siblingLinks.find((u) => /^https?:\/\/(shop|store|buy|order|eshop|estore)\./i.test(u)) ?? null;
}

/** Pages a scan must check for its score to stand on its own: the product page, and the cart in a full scan. */
export function partialCoverage(r: Pick<ScanResult, "mode" | "pages" | "error">): ScanResult["partial"] {
  if (r.error) return undefined;
  const need: PageKind[] = r.mode === "full" ? ["product", "cart"] : ["product"];
  const missing = need.filter((k) => !r.pages.some((p) => p.kind === k && p.viewport === "desktop" && p.ok));
  if (!missing.length) return undefined;
  const reasons = missing.map((k) => {
    const label = k === "product" ? "product page" : k === "cart" ? "cart" : `${k} page`;
    return r.pages.some((p) => p.kind === k && p.skippedByRobots) ? `${label} not checked: the site's robots.txt asks scanners to stay out` : `${label} not checked: we couldn't find one to open`;
  });
  return { missing, reasons };
}
