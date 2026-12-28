/** Site-wide settings. Values marked TODO need the founder's input before launch. */
export const site = {
  name: "NudgeAudit",
  // TODO: replace with the real domain once bought.
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://nudgeaudit.in",
  // TODO: replace with a monitored inbox on the real domain.
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "hello@nudgeaudit.in",
  /** NEXT_PUBLIC_FREE_SCAN=off pauses the public free scan (the form shows a notice instead). */
  freeScanOpen: process.env.NEXT_PUBLIC_FREE_SCAN !== "off",
  /** NEXT_PUBLIC_ONLINE_PAYMENT=on shows "Buy now" (Razorpay checkout) on plans that have a buyPlan. */
  onlinePayment: process.env.NEXT_PUBLIC_ONLINE_PAYMENT === "on",
  ruleDate: "1 January 2027",
  /** The business that sells NudgeAudit. Shown in the footer, contact, terms, privacy and invoices. */
  operator: {
    name: "M/s Intellipath",
    kind: "Partnership firm",
    gstin: "29AAKFI0764K1ZY",
    address: ["G1, Gitanjali Pride-2, 6th Cross, 5th Main", "Malleshpalya, Bengaluru, Karnataka 560075"],
  },
  /** Show Intellipath's legal name, address and GSTIN on the Contact and About pages (needed for the Razorpay website check). */
  showBusinessAddress: true,
  launchOfferEnds: "31 December 2026",
};

export type PatternInfo = { name: string; description: string; publicScan: "yes" | "partial" | "paid" | "no"; note?: string };

/** The 13 patterns in Annexure 1 of the CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023. */
export const PATTERNS: PatternInfo[] = [
  { name: "False urgency", description: "Countdown timers that reset, “23 people viewing”, “only 2 left” claims that are not true.", publicScan: "yes" },
  { name: "Basket sneaking", description: "Insurance, donations, paid add-ons or a subscription added instead of a one-time purchase, without the buyer choosing them.", publicScan: "paid", note: "Checked in the cart, in the paid audit" },
  { name: "Confirm shaming", description: "Decline buttons such as “No thanks, I like paying full price”.", publicScan: "yes" },
  { name: "Forced action", description: "Making visitors sign up, share a phone number or download an app before they can browse, see prices or buy.", publicScan: "yes" },
  { name: "Subscription trap", description: "Cancellation that is hard or hidden, or card details demanded for a free trial.", publicScan: "paid", note: "Cancellation sits behind a login; checked in the paid audit with your help" },
  { name: "Interface interference", description: "Pop-ups with tiny or missing close buttons, faint “No” options and pre-ticked consent boxes.", publicScan: "partial", note: "Faint “No” buttons are checked in the paid audit" },
  { name: "Bait and switch", description: "Advertising one product or price and delivering another.", publicScan: "paid", note: "Checked in the paid audit" },
  { name: "Drip pricing", description: "Platform, convenience or handling fees that appear only in the cart.", publicScan: "paid", note: "Cart fees checked in the paid audit; fees added at checkout are not tested" },
  { name: "Disguised advertisement", description: "Sponsored content made to look like organic listings or reviews.", publicScan: "yes" },
  { name: "Nagging", description: "Pop-ups that come back after being closed, and notification or app-download prompts on arrival.", publicScan: "yes" },
  { name: "Trick question", description: "Double negatives and confusing wording on consent boxes.", publicScan: "yes" },
  { name: "SaaS billing", description: "Trials that silently convert to paid plans, and silent renewals.", publicScan: "no", note: "Needs account access" },
  { name: "Rogue malware", description: "Fake virus alerts and forced downloads.", publicScan: "partial", note: "Fake alerts only" },
];

export const DUTIES = [
  { name: "30-day prior price", description: "Struck-through “was” prices must match the lowest price of the last 30 days." },
  { name: "Grievance officer", description: "Name and contact details of a grievance officer, visible on the site." },
  { name: "Country of origin", description: "Stated on every product page, with importer details for imported goods." },
  { name: "Business details", description: "Legal name, address and customer-care contact shown on the site." },
];

export const PLANS = [
  {
    name: "Free scan",
    price: "₹0",
    amount: 0,
    period: "",
    audience: "Every store",
    features: ["Home and product page, desktop", "Score out of 100", "Top three findings with screenshots", "Full list after you enter your email"],
    cta: { label: process.env.NEXT_PUBLIC_FREE_SCAN === "off" ? "Ask for a free first look" : "Scan your store", href: process.env.NEXT_PUBLIC_FREE_SCAN === "off" ? "mailto:" : "/#scan", subject: "Free first look for my store" },
  },
  {
    name: "Self-audit",
    price: "₹4,999",
    amount: 4999,
    period: "a year + GST",
    audience: "D2C brands under ₹5 crore revenue",
    features: ["One site, desktop and mobile", "Up to 100 product pages across up to 30 categories", "Full walk up to the cart, never pays", "Evidence PDF mapped to all 13 patterns", "Certificate PDF and storefront badge", "One re-scan after your fixes"],
    cta: { label: "Book your audit", href: "mailto:", subject: "Book a NudgeAudit self-audit" },
    /** Plan id for online checkout at /buy. Add buyPlan: "pro" to the Pro plan to sell it online too. */
    buyPlan: "self_audit",
    highlight: true,
  },
  {
    name: "Pro",
    price: "₹14,999",
    amount: 14999,
    period: "a year + GST",
    audience: "Funded brands and multi-brand houses",
    features: ["Up to three domains", "Everything in Self-audit, for each domain", "Automatic re-scan every 3 months", "Priority fix verification"],
    cta: { label: "Email us", href: "mailto:", subject: "NudgeAudit Pro" },
  },
];
