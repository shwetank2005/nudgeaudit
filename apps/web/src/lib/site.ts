/** Site-wide settings. Values marked TODO need the founder's input before launch. */
export const site = {
  name: "NudgeAudit",
  // TODO: replace with the real domain once bought.
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://nudgeaudit.in",
  // TODO: replace with a monitored inbox on the real domain.
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "hello@nudgeaudit.in",
  ruleDate: "1 January 2027",
  launchOfferEnds: "31 December 2026",
};

export type PatternInfo = { name: string; description: string; publicScan: "yes" | "partial" | "paid" | "no"; note?: string };

/** The 13 patterns in Annexure 1 of the CCPA Guidelines for Prevention and Regulation of Dark Patterns, 2023. */
export const PATTERNS: PatternInfo[] = [
  { name: "False urgency", description: "Countdown timers that reset, “23 people viewing”, “only 2 left” claims that are not true.", publicScan: "yes" },
  { name: "Basket sneaking", description: "Insurance, donations, gift wrap or other items added to the cart without the buyer choosing them.", publicScan: "yes" },
  { name: "Confirm shaming", description: "Decline buttons such as “No thanks, I like paying full price”.", publicScan: "yes" },
  { name: "Forced action", description: "Making visitors sign up or share a phone number before they can browse or see prices.", publicScan: "yes" },
  { name: "Subscription trap", description: "Subscriptions selected by default, or hard to cancel.", publicScan: "partial", note: "Cancellation sits behind a login" },
  { name: "Interface interference", description: "Pre-ticked consent boxes and pop-ups that are hard to close.", publicScan: "yes" },
  { name: "Bait and switch", description: "Advertising one product or price and delivering another.", publicScan: "paid", note: "Checked in the paid audit" },
  { name: "Drip pricing", description: "Platform, convenience or handling fees that appear only in the cart or at checkout.", publicScan: "yes" },
  { name: "Disguised advertisement", description: "Sponsored content made to look like organic listings or reviews.", publicScan: "yes" },
  { name: "Nagging", description: "Pop-ups that come back after the visitor has closed them.", publicScan: "yes" },
  { name: "Trick question", description: "Double negatives and confusing wording on consent boxes.", publicScan: "yes" },
  { name: "SaaS billing", description: "Trials that silently convert to paid plans, and silent renewals.", publicScan: "no", note: "Needs account access" },
  { name: "Rogue malware", description: "Fake virus alerts and forced downloads.", publicScan: "partial", note: "Fake alerts only" },
];

export const DUTIES = [
  { name: "30-day prior price", description: "Struck-through “was” prices must match the lowest price of the last 30 days." },
  { name: "Grievance officer", description: "Name and contact details of a grievance officer, visible on the site." },
  { name: "Country of origin", description: "Stated on every product page, with importer details for imported goods." },
];

export const PLANS = [
  {
    name: "Free scan",
    price: "₹0",
    period: "",
    audience: "Every store",
    features: ["Home and product page, desktop", "Score out of 100", "Top three findings with screenshots", "Full list by email"],
    cta: { label: "Scan your store", href: "/#scan" },
  },
  {
    name: "Self-audit",
    price: "₹4,999",
    period: "a year + GST",
    audience: "D2C brands under ₹5 crore revenue",
    features: ["One site, desktop and mobile", "Full walk up to the payment step, never pays", "Evidence PDF mapped to all 13 patterns", "Certificate page and storefront badge", "One re-scan after your fixes"],
    cta: { label: "Start with a free scan", href: "/#scan" },
    highlight: true,
  },
  {
    name: "Pro",
    price: "₹14,999",
    period: "a year + GST",
    audience: "Funded brands and multi-brand houses",
    features: ["Up to three domains", "Quarterly re-scans", "30-day price-history tracking", "Priority fix verification"],
    cta: { label: "Talk to us", href: "mailto:" },
  },
];
