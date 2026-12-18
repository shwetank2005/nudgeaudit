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
  /** Where the duty comes from. Guidelines = CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023. Rules = Consumer Protection (E-Commerce) Rules, 2020 as amended by G.S.R. 789(E), 9 Sep 2026. */
  legal: string;
}

export const CATALOGUE: CheckInfo[] = [
  {
    id: "false_urgency",
    name: "False urgency",
    kind: "pattern",
    description: "Countdown timers, \"X people viewing\", \"only N left\" or \"selling fast\" claims that push a buyer to act now when they are not true.",
    fix: "Remove timers that reset or are not tied to a real sale end time, and remove viewer or sales counters you cannot back with live data.",
    legal: `Guidelines, Annexure 1 item 1 (illustrations: fake "only N left"/"N viewing"; invented limited-time sale)`,
  },
  {
    id: "basket_sneaking",
    name: "Basket sneaking",
    kind: "pattern",
    description: "Items, donations, insurance or fees added to the cart without the buyer choosing them.",
    fix: "Make every add-on opt-in. The cart should hold only what the buyer added.",
    legal: "Guidelines, Annexure 1 item 2 (illustrations: pre-ticked paid add-ons; subscription added to a one-time purchase; automatic insurance). Carve-out: free samples and necessary fees disclosed at purchase, such as delivery, gift wrap, taxes. Also Rules 4(9): no pre-ticked purchase consent",
  },
  {
    id: "confirm_shaming",
    name: "Confirm shaming",
    kind: "pattern",
    description: "Decline buttons worded to make the buyer feel guilty, such as \"No thanks, I like paying full price\".",
    fix: "Use neutral decline text such as \"No thanks\" or \"Close\".",
    legal: `Guidelines, Annexure 1 item 3 (illustration: "I will stay unsecured")`,
  },
  {
    id: "forced_action",
    name: "Forced action",
    kind: "pattern",
    description: "Making the buyer sign up, share a phone number or download an app before they can browse, see prices or buy.",
    fix: "Let visitors browse and see prices without signing up, and make sign-up pop-ups easy to close.",
    legal: "Guidelines, Annexure 1 item 4 (illustrations include forced newsletter sign-up, forced unrelated app, unnecessary personal data)",
  },
  {
    id: "subscription_trap",
    name: "Subscription trap",
    kind: "pattern",
    description: "Cancellation that is hard, hidden or confusing, or payment details demanded for a free trial.",
    publicScanLimit: "Cancellation flows sit behind a login, so a public scan cannot test them. A subscription pre-selected instead of a one-time purchase is reported under basket sneaking.",
    fix: "Default to one-time purchase and show the cancellation route next to the subscribe option.",
    legal: "Guidelines, Annexure 1 item 5 (hard or hidden cancellation; payment details for a free trial); related Rules 7(1)(c)",
  },
  {
    id: "interface_interference",
    name: "Interface interference",
    kind: "pattern",
    description: "Design that hides the choice a buyer wants: pop-ups with tiny or missing close buttons, faint \"No\" options, pre-ticked consent boxes.",
    fix: "Leave consent and add-on boxes unticked, and give every pop-up a visible close button at least 24 px wide.",
    legal: `Guidelines, Annexure 1 item 6 (illustrations: faint "No" option, tiny or disguised close button, close icon that opens an ad)`,
  },
  {
    id: "bait_and_switch",
    name: "Bait and switch",
    kind: "pattern",
    description: "Advertising one product or price and delivering another.",
    publicScanLimit: "Needs the ad or offer the buyer clicked and the final order, which a public crawl does not see.",
    fix: "Honour advertised prices and products, or state the conditions next to the offer.",
    legal: "Guidelines, Annexure 1 item 7; related Rules 7(3) (ads must match the product)",
  },
  {
    id: "drip_pricing",
    name: "Drip pricing",
    kind: "pattern",
    description: "Fees such as platform, convenience or handling charges that appear only in the cart or at checkout.",
    fix: "Show the full price, including any compulsory fee, on the product page.",
    legal: "Guidelines, Annexure 1 item 8 (price elements not revealed upfront, or raised after checkout); related Rules 7(1)(e) (total price with breakup of compulsory charges)",
  },
  {
    id: "disguised_advertisement",
    name: "Disguised advertisement",
    kind: "pattern",
    description: "Ads or sponsored listings dressed up as organic content or reviews.",
    fix: "Label sponsored content clearly and in a readable size.",
    legal: "Guidelines, Annexure 1 item 9; Rules 4(12) (sponsored listings clearly identified)",
  },
  {
    id: "nagging",
    name: "Nagging",
    kind: "pattern",
    description: "Repeated pop-ups and requests, such as app-download or notification prompts, that interrupt the buyer.",
    fix: "Show a marketing pop-up at most once per visit and respect the close action.",
    legal: "Guidelines, Annexure 1 item 10 (illustrations: repeated app-download, phone-number and notification requests)",
  },
  {
    id: "trick_question",
    name: "Trick question",
    kind: "pattern",
    description: "Confusing wording, such as double negatives, on consent and opt-out boxes.",
    fix: "Word every checkbox as a plain opt-in: \"Send me offers by email\".",
    legal: "Guidelines, Annexure 1 item 11 (double negatives, mismatched answer labels)",
  },
  {
    id: "saas_billing",
    name: "SaaS billing",
    kind: "pattern",
    description: "Silent recurring charges, such as free trials that roll into paid plans without notice.",
    publicScanLimit: "Applies to recurring billing inside an account, which a public crawl cannot see.",
    fix: "Notify buyers before a trial converts and before each renewal.",
    legal: "Guidelines, Annexure 1 item 12",
  },
  {
    id: "rogue_malware",
    name: "Rogue malware",
    kind: "pattern",
    description: "Scareware or malware, such as fake virus warnings.",
    publicScanLimit: "Not tested: we do not run downloads. We flag only obvious fake-alert pop-ups.",
    fix: "Remove any third-party script that shows fake alerts or forces downloads.",
    legal: "Guidelines, Annexure 1 item 13",
  },
  {
    id: "prior_price",
    name: "30-day prior price",
    kind: "duty",
    description: "Struck-through \"was\" prices must match the lowest price in the previous 30 days.",
    fix: "Keep a price history and only show a struck-through price you can prove from the last 30 days.",
    legal: "Rules 4(13): with a price reduction, show the prior price = lowest price in the preceding 30 days",
  },
  {
    id: "grievance_officer",
    name: "Grievance officer",
    kind: "duty",
    description: "The site must name a grievance officer with contact details.",
    fix: "Add a grievance officer's name, email and phone to the footer or a linked page.",
    legal: "Rules 4(2)(d), 4(4) and 4(5): grievance officer name, designation and contact displayed; 48 h acknowledgement",
  },
  {
    id: "country_of_origin",
    name: "Country of origin",
    kind: "duty",
    description: "Product pages must state the country of origin (and importer for imported goods).",
    fix: "Add \"Country of origin\" to every product page.",
    legal: "Rules 4(6) for imported goods (importer, and full country of origin per the Legal Metrology (Packaged Commodities) Rules, 2011); 6(5)(d) for marketplace sellers",
  },
  {
    id: "entity_details",
    name: "Business details",
    kind: "duty",
    description: "Legal name, geographic address and customer-care contact shown on the site.",
    fix: "Show your legal entity name, registered or principal address, and a customer-care phone or email in the footer or on a contact page.",
    legal: "Rules 4(2) (as amended): legal name, principal geographic address, website and customer-care / grievance contacts displayed prominently",
  },
];

export const CHECK_BY_ID: Record<CheckId, CheckInfo> = Object.fromEntries(
  CATALOGUE.map((c) => [c.id, c]),
) as Record<CheckId, CheckInfo>;
