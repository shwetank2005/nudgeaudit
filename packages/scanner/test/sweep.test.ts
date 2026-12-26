import { describe, expect, it } from "vitest";
import { locsFrom, NOT_A_CATEGORY, planSweep, spreadPick, sweepKindsOf, SweepTally } from "../src/sweep.js";
import type { Signals } from "../src/detectors/signals.js";

const sig = (o: Partial<Signals>): Signals =>
  ({ url: "", title: "", platform: "shopify", urgency: [], timers: [], scarcity: [], confirmShaming: [], preChecked: [], trickQuestions: [], modals: [], struckPrices: [], fees: [], sponsored: [], malware: [], grievance: { found: false, text: null, href: null }, countryOfOrigin: { found: true, text: "Made in India" }, links: [], siblingLinks: [], bodyTextSample: "", ...o }) as Signals;

describe("catalogue sweep", () => {
  it("spreads picks over the whole list", () => {
    expect(spreadPick([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3)).toEqual([1, 4, 7]);
    expect(spreadPick([1, 2], 5)).toEqual([1, 2]);
  });
  it("takes one product per category first, then fills with spread picks, never twice", () => {
    const plan = planSweep(
      [
        { url: "a", category: "Earrings" },
        { url: "b", category: "Rings" },
        { url: "a", category: "Sale" },
      ],
      ["a", "b", "c", "d", "e", "f"],
      4,
    );
    expect(plan.map((p) => p.url)).toEqual(["a", "b", "c", "e"]);
    expect(plan[0]!.category).toBe("Earrings");
  });
  it("skips collections that are the whole catalogue", () => {
    expect(NOT_A_CATEGORY.test("all")).toBe(true);
    expect(NOT_A_CATEGORY.test("frontpage")).toBe(true);
    expect(NOT_A_CATEGORY.test("earrings")).toBe(false);
  });
  it("reads sitemap locations", () => {
    expect(locsFrom("<urlset><url><loc>https://x.in/products/a?b=1&amp;c=2</loc></url></urlset>")).toEqual(["https://x.in/products/a?b=1&c=2"]);
  });
  it("reduces a product page to pattern kinds", () => {
    const k = sweepKindsOf(
      sig({
        urgency: [{ mark: "m1", text: "18 people are viewing this right now", kind: "social_proof_counter" }],
        timers: [{ mark: "m2", text: "Sale ends in 02:10:05" }],
        countryOfOrigin: { found: false, text: null },
      }),
    ).map((x) => x.kind);
    expect(k).toEqual(["counter", "countdown", "no_country_of_origin"]);
  });
  it("counts products and categories per pattern", () => {
    const t = new SweepTally();
    t.add("u1", [{ kind: "counter", text: "18 viewing" }], { counter: ["app: sales-pop"] }, "Earrings");
    t.add("u2", [{ kind: "counter", text: "9 viewing" }], {}, "Rings");
    t.add("u3", [], {}, "Gift cards");
    const s = t.summary(120, false, undefined, 5);
    expect(s.checked).toBe(3);
    expect(s.categoriesChecked).toBe(3);
    expect(s.patterns[0]).toMatchObject({ kind: "counter", products: 2, sample: "18 viewing", sources: ["app: sales-pop"] });
    expect(s.patterns[0]!.categories!.map((c) => c.name)).toEqual(["Earrings", "Rings"]);
  });
});

describe("category clean-up", () => {
  it("merges near-duplicate collections", async () => {
    const { dedupeCategories } = await import("../src/sweep.js");
    const out = dedupeCategories([{ title: "Ficus plants" }, { title: "Ficus Pot Plants" }, { title: "Aglaonema plants" }, { title: "Aglaonema Pot Plant" }, { title: "Seeds" }]);
    expect(out.map((c) => c.title)).toEqual(["Ficus plants", "Aglaonema plants", "Seeds"]);
  });
  it("only names app scripts that look like urgency apps", async () => {
    const { SOURCE_HINT } = await import("../src/sweep.js");
    expect(SOURCE_HINT.test("whatsapp-abandoned-cart")).toBe(false);
    expect(SOURCE_HINT.test("product__info-wrapper")).toBe(false);
    expect(SOURCE_HINT.test("hurrify-countdown")).toBe(true);
  });
});
