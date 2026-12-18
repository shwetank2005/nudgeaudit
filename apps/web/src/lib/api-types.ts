// Mirrors publicView() in packages/scanner/src/server.ts.
import type { Status } from "@/components/status-pill";

export interface ApiFinding {
  id: string;
  check: string;
  checkName: string;
  severity: "fix" | "review";
  title: string;
  evidence: string;
  page: "home" | "collection" | "product" | "cart";
  viewport: "desktop" | "mobile";
  url: string;
  screenshot: string | null;
  fix: string;
}

export interface ApiCheck {
  check: string;
  name: string;
  status: Status;
  note?: string;
  description: string;
  fix: string;
  kind: "pattern" | "duty";
}

export interface ApiScan {
  id: string;
  url: string;
  host: string;
  status: "queued" | "running" | "done" | "failed";
  createdAt: string;
  position?: number;
  unlocked?: boolean;
  error?: string;
  result?: {
    host: string;
    finalUrl: string;
    platform: string;
    finishedAt: string;
    durationMs: number;
    score: number;
    band: "low_risk" | "needs_attention" | "high_risk";
    /** Set when the product page (or cart) couldn't be checked: the score covers less than usual. */
    partial?: { missing: string[]; reasons: string[] } | null;
    counts: Record<Status, number>;
    checks: ApiCheck[];
    totalFindings: number;
    findings: ApiFinding[];
    pages: { kind: string; viewport: string; ok: boolean }[];
  };
}
