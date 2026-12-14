import type { CheckId } from "./types.js";

export interface CheckInfo {
  id: CheckId;
  name: string;
  /** "pattern" = one of the 13 in the 2023 Guidelines; "duty" = other 1 Jan 2027 duty. */
  kind: "pattern" | "duty";
  /** Plain-language description for reports and the landing page. */
  description: string;
  /** Can a crawl of public pages say anything about it? If not, the reason. */
  publicScanLimit?: string;
  fix: string;
}

export const CATALOGUE: CheckInfo[] = [
  {
    id: "false_urgency",
    name: "False urgency",
    kind: "pattern",
    description: "Countdown timers, \"X people viewing\" or \"selling fast\" claims that push a buyer to act now.",
    fix: "Remove timers that reset or are not tied to a real sale end time, and remove viewer or sales counters you cannot back with live data.",
  },
  {
    id: "basket_sneaking",
    name: "Basket sneaking",
    kind: "pattern",
    description: "Items, donations, insurance or fees added to the cart without the buyer choosing them.",
    fix: "Make every add-on opt-in. The cart should hold only what the buyer added.",
  },
  {
    id: "confirm_shaming",
    name: "Confirm shaming",
    kind: "pattern",
    description: "Decline buttons worded to make the buyer feel guilty, such as \"No thanks, I like paying full price\".",
    fix: "Use neutral decline text such as \"No thanks\" or \"Close\".",
  },
  {
    id: "forced_action",
    name: "Forced action",
    kind: "pattern",
    description: "Making the buyer sign up, share a phone number or download an app before they can browse or see prices.",
    fix: "Let visitors browse and see prices without signing up, and make sign-up pop-ups easy to close.",
  },
  {
    id: "subscription_trap",
    name: "Subscription trap",
    kind: "pattern",
    description: "Subscriptions selected by default, or hard to cancel.",
    publicScanLimit: "Cancellation flows sit behind a login, so we only check whether a subscription is pre-selected.",
    fix: "Default to one-time purchase and show the cancellation route next to the subscribe option.",
  },
  {
    id: "interface_interference",
    name: "Interface interference",
    kind: "pattern",
    description: "Pre-ticked boxes and pop-ups that are hard to close, which steer the buyer away from their choice.",
    fix: "Leave consent and add-on boxes unticked, and give every pop-up a visible close button at least 24 px wide.",
  },
  {
    id: "bait_and_switch",
    name: "Bait and switch",
    kind: "pattern",
    description: "Advertising one product or price and delivering another.",
    publicScanLimit: "Needs the ad or offer the buyer clicked and the final order, which a public crawl does not see.",
    fix: "Honour advertised prices and products, or state the conditions next to the offer.",
  },
  {
    id: "drip_pricing",
    name: "Drip pricing",
    kind: "pattern",
    description: "Fees such as platform, convenience or handling charges that appear only in the cart or at checkout.",
    fix: "Show the full price, including any compulsory fee, on the product page.",
  },
  {
    id: "disguised_advertisement",
    name: "Disguised advertisement",
    kind: "pattern",
    description: "Ads or sponsored listings dressed up as organic content or reviews.",
    fix: "Label sponsored content clearly and in a readable size.",
  },
  {
    id: "nagging",
    name: "Nagging",
    kind: "pattern",
    description: "Repeated pop-ups and requests that interrupt the buyer.",
    fix: "Show a marketing pop-up at most once per visit and respect the close action.",
  },
  {
    id: "trick_question",
    name: "Trick question",
    kind: "pattern",
    description: "Confusing wording, such as double negatives, on consent and opt-out boxes.",
    fix: "Word every checkbox as a plain opt-in: \"Send me offers by email\".",
  },
  {
    id: "saas_billing",
    name: "SaaS billing",
    kind: "pattern",
    description: "Silent recurring charges, such as free trials that roll into paid plans without notice.",
    publicScanLimit: "Applies to recurring billing inside an account, which a public crawl cannot see.",
    fix: "Notify buyers before a trial converts and before each renewal.",
  },
  {
    id: "rogue_malware",
    name: "Rogue malware",
    kind: "pattern",
    description: "Scareware or malware, such as fake virus warnings.",
    publicScanLimit: "Not tested: we do not run downloads. We flag only obvious fake-alert pop-ups.",
    fix: "Remove any third-party script that shows fake alerts or forces downloads.",
  },
  {
    id: "prior_price",
    name: "30-day prior price",
    kind: "duty",
    description: "Struck-through \"was\" prices must match the lowest price in the previous 30 days.",
    fix: "Keep a price history and only show a struck-through price you can prove from the last 30 days.",
  },
  {
    id: "grievance_officer",
    name: "Grievance officer",
    kind: "duty",
    description: "The site must name a grievance officer with contact details.",
    fix: "Add a grievance officer's name, email and phone to the footer or a linked page.",
  },
  {
    id: "country_of_origin",
    name: "Country of origin",
    kind: "duty",
    description: "Product pages must state the country of origin (and importer for imported goods).",
    fix: "Add \"Country of origin\" to every product page.",
  },
];

export const CHECK_BY_ID: Record<CheckId, CheckInfo> = Object.fromEntries(
  CATALOGUE.map((c) => [c.id, c]),
) as Record<CheckId, CheckInfo>;
