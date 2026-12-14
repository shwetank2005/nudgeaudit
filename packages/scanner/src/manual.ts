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
}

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

  const result: ScanResult = { ...r, checks, ...scoreChecks(checks), reviewedBy: input.reviewer, declaredBy: signed ? q.signedBy : undefined };
  return { result, rejected };
}
