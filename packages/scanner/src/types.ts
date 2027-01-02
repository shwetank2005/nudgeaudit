/**
 * Shared types for scan results. The web app imports these, so keep them
 * free of Node-only imports.
 */

/** The 13 patterns in Annexure 1 of the CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023. */
export type PatternId =
  | "false_urgency"
  | "basket_sneaking"
  | "confirm_shaming"
  | "forced_action"
  | "subscription_trap"
  | "interface_interference"
  | "bait_and_switch"
  | "drip_pricing"
  | "disguised_advertisement"
  | "nagging"
  | "trick_question"
  | "saas_billing"
  | "rogue_malware";

/** Other duties under the E-Commerce Amendment Rules 2026 that we can check from public pages. */
export type DutyId = "prior_price" | "grievance_officer" | "country_of_origin" | "entity_details";

export type CheckId = PatternId | DutyId;

/**
 * fix: strong signal, very likely a breach.
 * review: a human must look (e.g. "only 3 left" may be true stock).
 */
export type Severity = "fix" | "review";

export type CheckStatus = "fix" | "review" | "pass" | "not_checked";

/** scan: automated crawl. reviewer_test: a person tested it (e.g. with a store test login). store_declaration: signed answer in the store questionnaire. */
export type CheckMethod = "scan" | "reviewer_test" | "store_declaration";

export type PageKind = "home" | "collection" | "product" | "cart";

export type Viewport = "desktop" | "mobile";

export interface Finding {
  id: string;
  check: CheckId;
  severity: Severity;
  /** One plain-language sentence a founder can act on. */
  title: string;
  /** What the bot saw, e.g. the matched text. */
  evidence: string;
  page: PageKind;
  viewport: Viewport;
  url: string;
  /** Path relative to the scan's output directory. */
  screenshot?: string;
  /** Detector confidence 0..1, used to rank "top findings". */
  confidence: number;
}

export interface CheckResult {
  check: CheckId;
  name: string;
  status: CheckStatus;
  /** How the status was reached. Missing = automated scan. */
  method?: CheckMethod;
  /** false when the store declared the pattern cannot occur (e.g. no subscriptions sold). Status is then "pass". */
  applicable?: boolean;
  /** Manual evidence files, relative to the scan's output directory. */
  evidence?: string[];
  /** Why it was not checked, or a short note on what was checked. */
  note?: string;
  /**
   * For a "review" check only: the reviewer examined the items, agrees they are not dark
   * patterns, and gives this reason (with evidence), e.g. "gift-wrap fee is shown before purchase".
   * The check stays "review" so its findings still show, but it no longer counts as open.
   */
  resolution?: string;
  findingIds: string[];
}

export interface PageVisit {
  kind: PageKind;
  viewport: Viewport;
  url: string;
  ok: boolean;
  error?: string;
  skippedByRobots?: boolean;
}

export interface ScanResult {
  version: 1;
  inputUrl: string;
  finalUrl: string;
  host: string;
  platform: "shopify" | "woocommerce" | "unknown";
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  mode: ScanMode;
  score: number;
  band: "low_risk" | "needs_attention" | "high_risk";
  counts: { fix: number; review: number; pass: number; not_checked: number };
  checks: CheckResult[];
  findings: Finding[];
  pages: PageVisit[];
  /** Person who reviewed findings and ran the manual checks, if any. */
  reviewedBy?: string;
  /** Who signed the store questionnaire, e.g. "Asha Rao, Director". */
  declaredBy?: string;
  /** The store's signed answer that its checkout adds no fee or item not already shown in the cart. */
  checkoutDeclared?: boolean;
  /** Set when the scan as a whole failed (site down, blocked, robots disallows home). */
  error?: string;
  /**
   * Pages the scan should have checked but did not (robots.txt forbids them, or none was found).
   * The score then covers less than usual and must be shown as "Partial", never as a clean result.
   */
  partial?: { missing: PageKind[]; reasons: string[] };
  /** Paid audit only: many product pages opened to count how widely each pattern appears. */
  sweep?: SweepSummary;
}

export type SweepKind = "counter" | "countdown" | "low_stock" | "urgency_wording" | "struck_price" | "no_country_of_origin";

export interface SweepPattern {
  kind: SweepKind;
  /** Product pages (of those checked) where it appeared. */
  products: number;
  /** Up to 3 product addresses where it was seen. */
  examples: string[];
  /** One example of the wording seen, e.g. "18 people are viewing this right now". */
  sample?: string;
  /** Page elements or app scripts that likely create it (class names, Shopify app extension names). */
  sources: string[];
  /** Categories (collections) in which it was seen, with one example product each. */
  categories?: { name: string; url: string; title?: string }[];
}

export interface SweepSummary {
  /** Products the store lists publicly (Shopify product list or sitemap); null if unknown. */
  catalogueSize: number | null;
  /** True when the store lists more products than we could count. */
  catalogueAtLeast?: boolean;
  checked: number;
  failed: number;
  /** Categories the store lists, and how many we opened at least one product from. */
  categoryTotal?: number;
  categoriesChecked?: number;
  /** Why the sweep stopped before reaching its target, e.g. the store asked us to slow down. */
  stoppedEarly?: string;
  patterns: SweepPattern[];
}

/** quick: home + product, desktop only (free scan). full: home, collection, product, cart on desktop + mobile (outreach batch). */
export type ScanMode = "quick" | "full";
