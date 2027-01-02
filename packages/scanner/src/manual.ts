/**
 * Paid-audit step that covers what a public crawl cannot see: the store's
 * signed questionnaire plus a reviewer's own tests (e.g. with a test login the
 * store provides). Merged into a ScanResult before the report is written.
 *
 * Rules, so the certificate never claims more than was checked:
 * - A store declaration can only mark a check "not applicable" (e.g. "we sell no
 *   subscriptions"), and only when the questionnaire is signed.
 * - Anything else needs a reviewer test with at least one evidence file.
 * - A "fix" or "review" result needs a note saying what was seen.
 * - Checks with no valid entry stay "not checked", which keeps the statement a draft.
 * - Basket sneaking and drip pricing are seen only up to the cart. They stay passed only
 *   with the store's signed answer that checkout adds nothing new; "yes" makes drip pricing
 *   a review item, and no answer leaves both "not checked".
 * - A "review" check closes only when the reviewer agrees it is not a dark pattern, with a
 *   reason and an evidence file. The store's word alone never closes one.
 */
import { access } from "node:fs/promises";
import { join } from "node:path";
import { scoreChecks } from "./analyze.js";
import { CHECK_BY_ID } from "./catalogue.js";
import type { CheckId, CheckResult, CheckStatus, ScanResult } from "./types.js";

export interface Questionnaire {
  /** Name and designation of the person signing for the store. Required for any declaration to count. */
  signedBy?: string;
  sellsSubscriptions?: boolean;
  offersFreeTrials?: boolean;
  /** Sells any paid plan that renews automatically (memberships, SaaS, auto-replenish). */
  hasAutoRenewal?: boolean;
  /** Runs paid ads or offers on other channels that link to the store. */
  runsAds?: boolean;
  /** Checkout adds a fee, charge or item the buyer has not already seen in the cart. NudgeAudit never enters checkout. */
  checkoutAddsCharges?: boolean;
}

export interface ManualCheck {
  status: Exclude<CheckStatus, "not_checked">;
  method: "reviewer_test" | "store_declaration";
  note: string;
  /** Paths relative to the scan directory, e.g. "manual/cancel-1.png". */
  evidence?: string[];
}

export interface ManualInput {
  reviewer: string;
  questionnaire?: Questionnaire;
  checks?: Partial<Record<CheckId, ManualCheck>>;
  /**
   * "Review" checks the reviewer has examined and agrees are not dark patterns, e.g.
   * { "false_urgency": { "reason": "Stock labels match live Shopify inventory (report checked).", "evidence": ["manual/stock.png"] } }.
   * The store's word alone never closes one: the reviewer must agree and attach evidence.
   * Only for checks the scan marked "review", never "fix".
   */
  reviewed?: Partial<Record<CheckId, { reason: string; evidence: string[] }>>;
}

/** Checks the scan passes from the cart alone; checkout itself is never entered. */
const CHECKOUT_CHECKS: CheckId[] = ["basket_sneaking", "drip_pricing"];
const MIN_REASON = 20;

export interface ManualOutcome {
  result: ScanResult;
  /** Entries that were ignored, and why. Show these to the reviewer. */
  rejected: string[];
}

/** Which declarations make a check not applicable. */
const NOT_APPLICABLE: Partial<Record<CheckId, (q: Questionnaire) => string | null>> = {
  subscription_trap: (q) =>
    q.sellsSubscriptions === false && q.offersFreeTrials === false ? "Store declares it sells no subscriptions and offers no free trials." : null,
  saas_billing: (q) =>
    q.hasAutoRenewal === false && q.offersFreeTrials === false ? "Store declares it has no auto-renewing plans and no free trials." : null,
};

async function exists(dir: string, rel: string) {
  try {
    await access(join(dir, rel));
    return true;
  } catch {
    return false;
  }
}

export async function applyManualChecks(r: ScanResult, input: ManualInput, scanDir: string): Promise<ManualOutcome> {
  const rejected: string[] = [];
  const q = input.questionnaire ?? {};
  const signed = !!q.signedBy?.trim();
  const checks: CheckResult[] = [];

  for (const c of r.checks) {
    const entry = input.checks?.[c.check];
    const name = CHECK_BY_ID[c.check].name;
    if (entry) {
      const missing = (entry.evidence ?? []).length ? await Promise.all(entry.evidence!.map(async (e) => ((await exists(scanDir, e)) ? null : e))) : [];
      const bad = missing.filter(Boolean);
      if (entry.method === "store_declaration") {
        rejected.push(`${name}: a store declaration can only mark a check not applicable through the questionnaire; it needs a reviewer test instead.`);
      } else if (!entry.evidence?.length) {
        rejected.push(`${name}: reviewer test has no evidence file.`);
      } else if (bad.length) {
        rejected.push(`${name}: evidence file not found: ${bad.join(", ")}.`);
      } else if ((entry.status === "fix" || entry.status === "review") && !entry.note.trim()) {
        rejected.push(`${name}: a "${entry.status}" result needs a note saying what was seen.`);
      } else if (c.status !== "not_checked" && entry.status === "pass" && (c.status === "fix" || c.status === "review")) {
        rejected.push(`${name}: the scan found an issue; clear it with a re-scan, not a manual pass.`);
      } else {
        checks.push({ ...c, status: entry.status, method: "reviewer_test", note: entry.note, evidence: entry.evidence, applicable: true });
        continue;
      }
    }
    if (CHECKOUT_CHECKS.includes(c.check) && c.status === "pass" && (c.method ?? "scan") === "scan") {
      if (signed && q.checkoutAddsCharges === false) {
        checks.push({ ...c, note: "Cart checked by NudgeAudit after adding an item. The store declares, in its signed questionnaire, that checkout adds no fee or item not shown in the cart." });
      } else if (signed && q.checkoutAddsCharges === true && c.check === "drip_pricing") {
        checks.push({ ...c, status: "review", note: "The store declares that checkout adds a fee, charge or item not shown in the cart. Check each one is shown before the buyer reaches checkout." });
      } else if (signed && q.checkoutAddsCharges === true) {
        checks.push({ ...c, note: "Cart checked by NudgeAudit after adding an item. Charges added at checkout are reviewed under drip pricing." });
      } else {
        if (!signed || q.checkoutAddsCharges === undefined) rejected.push(`${name}: checked only up to the cart; needs the store's signed checkout answer.`);
        checks.push({ ...c, status: "not_checked", note: "Checked up to the cart. Checkout is never entered, and the store has not given its signed answer about checkout charges." });
      }
      continue;
    }
    if (c.status === "not_checked") {
      const why = NOT_APPLICABLE[c.check]?.(q);
      if (why && signed) {
        checks.push({ ...c, status: "pass", method: "store_declaration", applicable: false, note: why });
        continue;
      }
      if (why && !signed) rejected.push(`${name}: questionnaire answers make it not applicable, but the questionnaire is not signed.`);
    }
    checks.push(c);
  }

  for (const [id, entry] of Object.entries(input.reviewed ?? {}) as [CheckId, { reason?: unknown; evidence?: unknown }][]) {
    const i = checks.findIndex((c) => c.check === id);
    const c = checks[i];
    const name = CHECK_BY_ID[id]?.name ?? id;
    const reason = typeof entry?.reason === "string" ? entry.reason.trim() : "";
    const evidence = Array.isArray(entry?.evidence) ? entry.evidence.map(String) : [];
    const missing = (await Promise.all(evidence.map(async (e) => ((await exists(scanDir, e)) ? null : e)))).filter(Boolean);
    if (!c) rejected.push(`${name}: unknown check.`);
    else if (c.status !== "review") rejected.push(`${name}: only a "review" check can be closed (this one is "${c.status}").`);
    else if (reason.length < MIN_REASON) rejected.push(`${name}: say why the reviewer agrees it is not a dark pattern (at least ${MIN_REASON} characters).`);
    else if (!evidence.length) rejected.push(`${name}: closing a review item needs the reviewer's evidence file.`);
    else if (missing.length) rejected.push(`${name}: evidence file not found: ${missing.join(", ")}.`);
    else checks[i] = { ...c, resolution: reason, evidence: [...(c.evidence ?? []), ...evidence] };
  }

  const checkoutDeclared = signed && q.checkoutAddsCharges === false;
  const result: ScanResult = { ...r, checks, ...scoreChecks(checks), reviewedBy: input.reviewer, declaredBy: signed ? q.signedBy : undefined, checkoutDeclared };
  return { result, rejected };
}
