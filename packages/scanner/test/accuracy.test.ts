// Rules changed after the 18 Dec hand-check of 21 overnight-batch stores.
import { describe, expect, it } from "vitest";
import { classifyPreChecked, dedupeKey, dripPricing, entityFromText, findingsFromSignals, FORCED_TEXT, GRIEVANCE_TEXT, htmlToText } from "../src/analyze.js";
import type { Signals } from "../src/detectors/signals.js";
import { isCheckoutUrl, isPaymentAsset } from "../src/guard.js";
import { looksLikeBlockPage } from "../src/scan.js";
import { judgeTimer, parseCountdownSeconds, timerReset } from "../src/timer.js";

const base: Signals = {
  url: "https://x.in/",
  title: "",
  platform: "shopify",
  urgency: [],
  timers: [],
  scarcity: [],
  confirmShaming: [],
  preChecked: [],
  trickQuestions: [],
  modals: [],
  struckPrices: [],
  fees: [],
  sponsored: [],
  malware: [],
  grievance: { found: false, text: null, href: null },
  countryOfOrigin: { found: false, text: null },
  links: [],
  siblingLinks: [],
  bodyTextSample: "",
};
const ctx = { page: "home" as const, viewport: "desktop" as const, url: "https://x.in/" };
const modal = (o: Partial<Signals["modals"][number]>) => ({ mark: "m", text: "Get 10% off your first order", closeMark: null, closeSize: null, asksContact: true, ...o });

describe("pop-ups without a close button", () => {
  it("does not flag a pop-up with another way out (chooser, Continue in web)", () => {
    const f = findingsFromSignals({ ...base, modals: [modal({ otherExitMark: "x", blocksCenter: true })] }, ctx);
    expect(f.filter((x) => x.check === "interface_interference")).toHaveLength(0);
  });
  it("does not flag a bar or toast that leaves the middle of the screen free", () => {
    const f = findingsFromSignals({ ...base, modals: [modal({ otherExitMark: null, blocksCenter: false })] }, ctx);
    expect(f.filter((x) => x.check === "interface_interference")).toHaveLength(0);
  });
  it("flags a centred sign-up wall with no way out, and asks the scan to try Escape", () => {
    const f = findingsFromSignals({ ...base, modals: [modal({ otherExitMark: null, blocksCenter: true })] }, ctx);
    const ii = f.filter((x) => x.check === "interface_interference");
    expect(ii).toHaveLength(1);
    expect(ii[0]!.severity).toBe("fix");
    expect(ii[0]!.escapeTest).toBe("m");
  });
});

describe("countdowns", () => {
  it("parses two-part cart timers but not clock times", () => {
    expect(parseCountdownSeconds("20:00 min left to checkout")).toBe(1200);
    expect(parseCountdownSeconds("Cart reserved for 09:58")).toBe(598);
    expect(parseCountdownSeconds("Open 10:30 am")).toBeNull();
    expect(parseCountdownSeconds("Version 10:30")).toBeNull();
  });
  it("treats a frozen countdown that every visitor sees as a reset", () => {
    expect(judgeTimer("20:00 min left to checkout", "20:00 min left to checkout", 2500)).toBe("static");
    expect(timerReset({ seconds: 1200, at: 0 }, { seconds: 1200, at: 90_000 })).toBe(true);
  });
  it("keeps a frozen countdown with 'left' wording as a review finding", () => {
    const f = findingsFromSignals({ ...base, timers: [{ mark: "t", text: "20:00 min left to checkout" }] }, ctx, { t: "static" });
    expect(f).toHaveLength(1);
  });
  it("drops a static number without countdown wording", () => {
    const f = findingsFromSignals({ ...base, timers: [{ mark: "t", text: "Since 10:30:00" }] }, ctx, { t: "static" });
    expect(f).toHaveLength(0);
  });
  it("counts one timer once per page type, across layouts", () => {
    const a = findingsFromSignals({ ...base, timers: [{ mark: "a", text: "Sale ends in 02:10:05" }] }, ctx, { a: "ticking" })[0]!;
    const b = findingsFromSignals({ ...base, timers: [{ mark: "b", text: "02 Hrs 10 Min 01 Sec" }] }, { ...ctx, viewport: "mobile" }, { b: "ticking" })[0]!;
    const c = findingsFromSignals({ ...base, timers: [{ mark: "c", text: "Reserved for 4m : 55s" }] }, { ...ctx, page: "cart" }, { c: "ticking" })[0]!;
    expect(dedupeKey(a)).toBe(dedupeKey(b));
    expect(dedupeKey(c)).not.toBe(dedupeKey(a));
  });
});

describe("second-round fixes", () => {
  it("reads label-first and m:s timers", () => {
    expect(parseCountdownSeconds("Days 0 Hours 9 Minutes 28 Seconds 52")).toBe(9 * 3600 + 28 * 60 + 52);
    expect(parseCountdownSeconds("Your products are reserved for 4m : 55s")).toBe(295);
  });
  it("ignores an expired timer", () => {
    const f = findingsFromSignals({ ...base, timers: [{ mark: "t", text: "Ends in 0h 00m 00s" }] }, ctx, { t: "static" });
    expect(f).toHaveLength(0);
  });
  it("recognises more bot-block wording", () => {
    expect(looksLikeBlockPage("", "Access from bots, automated tools, scrapers and crawlers is prohibited.")).toBe(true);
    expect(looksLikeBlockPage("", "Your connection needs to be verified before you can proceed")).toBe(true);
  });
  it("accepts addresses without 'road' words", () => {
    expect(entityFromText("Plot 12, Udyog Vihar Phase 5, Gurugram 122001").address).toBe(true);
  });
  it("does not treat app promotion as a gate", () => {
    expect(FORCED_TEXT.test("Exclusive offers only on our app")).toBe(false);
    expect(FORCED_TEXT.test("Login to see prices")).toBe(true);
  });
  it("does not treat 'Use Fitcoins' as a pre-ticked add-on", () => {
    expect(classifyPreChecked("Use Fitcoins (120 available)")).toBe("benign");
  });
});

describe("third-round fixes", () => {
  it("only reads label-first when the label really comes first", () => {
    expect(parseCountdownSeconds("02 Hours 13 Mins 45 Secs 10 items left")).toBe(2 * 3600 + 13 * 60 + 45);
    expect(parseCountdownSeconds("01 Hours 40 Min 54 Sec 0 items")).toBe(3600 + 40 * 60 + 54);
    expect(parseCountdownSeconds("04 Days : 01 Hrs : 25 Mins : 29 Secs")).toBe(4 * 86400 + 3600 + 25 * 60 + 29);
    expect(parseCountdownSeconds("Days 0 Hours 9 Minutes 28 Seconds 52")).toBe(9 * 3600 + 28 * 60 + 52);
    expect(parseCountdownSeconds("Sale ends in 00:15:00")).toBe(900);
  });
  it("does not call a coupon toast with nothing to press a sign-up wall", () => {
    const f = findingsFromSignals({ ...base, modals: [modal({ text: "₹250 saved with SAVE250", asksContact: false, hasCommit: false, otherExitMark: null, blocksCenter: true })] }, ctx);
    expect(f.filter((x) => x.check === "interface_interference")).toHaveLength(0);
  });
});

describe("disclosures on policy pages", () => {
  it("finds a grievance email address", () => {
    expect(GRIEVANCE_TEXT.test("Write to grievance@cleardekho.com")).toBe(true);
  });
  it("reads entity details from a contact page", () => {
    const t = htmlToText("<footer><p>Acme Retail Private Limited</p><p>12, 4th Cross, Indiranagar, Bengaluru 560038, India</p><p>care&#64;acme.in</p></footer>");
    expect(entityFromText(t)).toEqual({ legalName: true, address: true, contact: true });
  });
  it("does not take 'Limited stock' or 'Limited Edition' for a company name", () => {
    expect(entityFromText("Limited stock! Shop our Limited Edition range").legalName).toBe(false);
    expect(entityFromText("© 2026 Acme Brands Limited. All rights reserved").legalName).toBe(true);
  });
});

describe("cart fees", () => {
  it("ignores offer copy that mentions a COD fee", () => {
    expect(dripPricing([{ mark: "a", text: "Pay online and save the COD fee" }], "")).toHaveLength(0);
    expect(dripPricing([{ mark: "a", text: "Use code PREPAID for no COD charges" }], "")).toHaveLength(0);
    expect(dripPricing([{ mark: "a", text: "Convenience fee ₹49" }], "")).toHaveLength(1);
  });
});

describe("guard", () => {
  it("lets checkout widget scripts load but never their pages or POSTs", () => {
    expect(isPaymentAsset("https://pdp.gokwik.co/build/gk.js", "GET", "script")).toBe(true);
    expect(isPaymentAsset("https://fastrr-boost-ui.pickrr.com/x.js", "GET", "script")).toBe(true);
    expect(isPaymentAsset("https://pdp.gokwik.co/v3/checkout", "GET", "document")).toBe(false);
    expect(isPaymentAsset("https://api.gokwik.co/v1/order", "POST", "fetch")).toBe(false);
    expect(isPaymentAsset("https://pdp.gokwik.co/checkout/x.js", "GET", "script")).toBe(false);
    expect(isCheckoutUrl("https://checkout.shopflo.co/x")).toBe(true);
  });
  it("recognises bot-protection pages", () => {
    expect(looksLikeBlockPage("Access denied", "Bots are prohibited on this site.")).toBe(true);
    expect(looksLikeBlockPage("Just a moment...", "Checking your browser")).toBe(true);
    expect(looksLikeBlockPage("Acme | Home", "Shop kurtas, sarees and more. ".repeat(200))).toBe(false);
  });
});
