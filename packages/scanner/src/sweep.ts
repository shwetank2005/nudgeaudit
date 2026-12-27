import type { Signals } from "./detectors/signals.js";
import type { SweepKind, SweepPattern, SweepSummary } from "./types.js";

/** Plain-language names for the report. */
export const SWEEP_LABEL: Record<SweepKind, string> = {
  counter: "Live viewer or sales counter",
  countdown: "Countdown timer",
  low_stock: "Low-stock message",
  urgency_wording: "Hurry / urgency wording",
  struck_price: "Struck-through (old) price",
  no_country_of_origin: "No country of origin stated",
};

/** What one product page showed, reduced to the sweep's pattern kinds. */
export function sweepKindsOf(sig: Signals): { kind: SweepKind; text?: string; mark?: string }[] {
  const out: { kind: SweepKind; text?: string; mark?: string }[] = [];
  const counter = sig.urgency.find((u) => u.kind === "social_proof_counter");
  if (counter) out.push({ kind: "counter", text: counter.text, mark: counter.mark });
  const hurry = sig.urgency.find((u) => u.kind !== "social_proof_counter");
  if (hurry) out.push({ kind: "urgency_wording", text: hurry.text, mark: hurry.mark });
  const timer = sig.timers.find((t) => !/^\D*0{1,2}\D+0{2}\D+0{2}\D*$/.test(t.text));
  if (timer) out.push({ kind: "countdown", text: timer.text, mark: timer.mark });
  const low = sig.scarcity[0];
  if (low) out.push({ kind: "low_stock", text: low.text, mark: low.mark });
  if (sig.struckPrices.length) out.push({ kind: "struck_price", text: sig.struckPrices[0]!.text, mark: sig.struckPrices[0]!.mark });
  if (!sig.countryOfOrigin.found) out.push({ kind: "no_country_of_origin" });
  return out;
}

/** Spread `n` picks evenly over a list, so a big catalogue is sampled end to end, not just its first page. */
export function spreadPick<T>(items: T[], n: number): T[] {
  if (items.length <= n) return items.slice();
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(items[Math.floor((i * items.length) / n)]!);
  return out;
}

/** Product addresses from a sitemap XML document (<loc> entries). */
export function locsFrom(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]!.replace(/&amp;/g, "&"));
}

/** Shopify app names (from app script paths) that point at an urgency, counter or stock app. Layout class names are not used: they mislead. */
export const SOURCE_HINT = /(timer|countdown|fomo|urgen|scarc|hurry|sales-?pop|social-?proof|visitor|viewer|stock-?(alert|counter|count)|sold-?count|live-?view)/i;

/** Collection titles that differ only by filler words ("Ficus plants" / "Ficus Pot Plants") are one category. */
export function categoryKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !/^(plants?|pots?|collections?|online|buy|the|and|for|of|in|with|shop|store|items?|products?|range|new|best|sellers?|sale|all)$/.test(w))
    .map((w) => w.replace(/(es|s)$/, ""))
    .join(" ")
    .trim() || title.toLowerCase();
}

/** Merge near-duplicate categories, keeping the first title of each. */
export function dedupeCategories<T extends { title: string }>(cols: T[]): T[] {
  const seen = new Set<string>();
  return cols.filter((c) => {
    const k = categoryKey(c.title);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export class SweepTally {
  private map = new Map<SweepKind, SweepPattern>();
  checked = 0;
  failed = 0;
  private cats = new Set<string>();

  add(url: string, found: { kind: SweepKind; text?: string }[], sources: Partial<Record<SweepKind, string[]>>, category?: string, title?: string) {
    this.checked++;
    if (category) this.cats.add(category);
    for (const f of found) {
      const p = this.map.get(f.kind) ?? { kind: f.kind, products: 0, examples: [], sources: [] };
      p.products++;
      if (category) {
        p.categories ??= [];
        if (!p.categories.some((c) => c.name === category)) p.categories.push({ name: category, url, ...(title ? { title: title.slice(0, 80) } : {}) });
      }
      if (p.examples.length < 3) p.examples.push(url);
      if (!p.sample && f.text) p.sample = f.text.slice(0, 140);
      for (const s of sources[f.kind] ?? []) if (!p.sources.includes(s) && p.sources.length < 4) p.sources.push(s);
      this.map.set(f.kind, p);
    }
  }

  summary(catalogueSize: number | null, atLeast: boolean, stoppedEarly?: string, categoryTotal?: number): SweepSummary {
    const order: SweepKind[] = ["counter", "countdown", "low_stock", "urgency_wording", "struck_price", "no_country_of_origin"];
    return {
      catalogueSize,
      ...(atLeast ? { catalogueAtLeast: true } : {}),
      checked: this.checked,
      failed: this.failed,
      ...(stoppedEarly ? { stoppedEarly } : {}),
      ...(categoryTotal ? { categoryTotal, categoriesChecked: this.cats.size } : {}),
      patterns: order.map((k) => this.map.get(k)).filter((p): p is SweepPattern => !!p),
    };
  }
}

/** Collections that are not real categories (the whole catalogue, the home page feed). */
export const NOT_A_CATEGORY = /^(all|frontpage|home|home-?page|all-products?|shop-all|everything|featured|new|new-?arrivals?|best-?sellers?)$/i;

/**
 * One product per category first (so every category is covered), then products spread over the
 * whole catalogue until `max`. Returns each pick with its category when known.
 */
export function planSweep(
  catPicks: { url: string; category: string }[],
  all: string[],
  max: number,
): { url: string; category?: string }[] {
  const out: { url: string; category?: string }[] = [];
  const seen = new Set<string>();
  for (const c of catPicks) {
    if (out.length >= max) break;
    if (seen.has(c.url)) continue;
    seen.add(c.url);
    out.push(c);
  }
  const rest = all.filter((u) => !seen.has(u));
  for (const u of spreadPick(rest, Math.max(0, max - out.length))) out.push({ url: u });
  return out;
}
