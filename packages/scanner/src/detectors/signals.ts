import { readFileSync } from "node:fs";
import type { Page } from "playwright";
import type { PageKind } from "../types.js";

export interface Marked {
  mark: string;
  text: string;
}

export interface ModalSignal {
  mark: string;
  text: string;
  closeMark: string | null;
  closeSize: { w: number; h: number } | null;
  /** Has a sign-up / submit / install button: it asks the visitor for something. */
  hasCommit?: boolean;
  /** A visible control that is not a close button but still lets the visitor move on (e.g. "Men" / "Women"). */
  otherExitMark?: string | null;
  /** Covers the middle of the viewport; bars and toasts at an edge do not. */
  blocksCenter?: boolean;
  asksContact: boolean;
}

export interface Signals {
  url: string;
  title: string;
  platform: "shopify" | "woocommerce" | "unknown";
  urgency: (Marked & { kind: "social_proof_counter" | "hurry_copy" })[];
  timers: Marked[];
  scarcity: Marked[];
  confirmShaming: Marked[];
  preChecked: (Marked & { inputType: string })[];
  trickQuestions: Marked[];
  modals: ModalSignal[];
  struckPrices: Marked[];
  fees: Marked[];
  sponsored: (Marked & { fontSize: number })[];
  malware: Marked[];
  grievance: { found: boolean; text: string | null; href: string | null };
  countryOfOrigin: { found: boolean; text: string | null };
  forcedText?: Marked[];
  notificationRequests?: number;
  entity?: { legalName: boolean; address: boolean; contact: boolean };
  links: string[];
  /** Origins on a subdomain of this host, e.g. https://shop.brand.in/ linked from brand.in. */
  siblingLinks: string[];
  bodyTextSample: string;
}

// Loaded once; the same file sits next to this module in src/ and dist/.
const INPAGE_SOURCE = readFileSync(new URL("./inpage.js", import.meta.url), "utf8").trim();

let counter = 0;

export async function collectSignals(page: Page, pageKind: PageKind): Promise<Signals> {
  const prefix = `${pageKind}${counter++}`;
  const expr = `(${INPAGE_SOURCE})(${JSON.stringify({ prefix, pageKind })})`;
  return (await page.evaluate(expr)) as Signals;
}

/** Reads the current text of marked elements; used to see whether a timer ticks. */
export async function readMarkedText(page: Page, marks: string[]): Promise<Record<string, string | null>> {
  return page.evaluate((ms) => {
    const res: Record<string, string | null> = {};
    const find = (root: Document | ShadowRoot, m: string): HTMLElement | null => {
      const hit = root.querySelector(`[data-na-mark="${m}"]`) as HTMLElement | null;
      if (hit) return hit;
      for (const e of Array.from(root.querySelectorAll("*"))) {
        if (!e.shadowRoot) continue;
        const h = find(e.shadowRoot, m);
        if (h) return h;
      }
      return null;
    };
    for (const m of ms) {
      const el = find(document, m);
      res[m] = el ? (el.innerText || "").replace(/\s+/g, " ").trim() : null;
    }
    return res;
  }, marks);
}
