# Legal mapping: every scanner check, mapped to its source

Checked on 14 Dec 2026. This is an engineering cross-check, not legal advice. The plan already calls for a written opinion from a consumer-law advocate, and that opinion should review this table.

## Sources and how reliable each one is

| Text | What I could read | Official? |
| --- | --- | --- |
| CCPA **Guidelines for Prevention and Regulation of Dark Patterns, 2023**, F. No. CCPA-1/1/2023-CCPA-(Reg), 30 Nov 2023 | Full notified text including Annexure 1 and its illustrations, as reproduced on TaxGuru ([link](https://taxguru.in/?p=896142)). The official **draft** PDF on consumeraffairs.nic.in ([link](https://consumeraffairs.nic.in/sites/default/files/file-uploads/latestnews/Draft%20Guidelines%20for%20Prevention%20and%20Regulation%20of%20Dark%20Patterns%202023.pdf)) has the same illustrations for the first 10 patterns. | **Not the gazette PDF.** It is a reproduction, cross-checked against the official draft and against the law-firm summaries from JSA and Deloitte. |
| **Consumer Protection (E-Commerce) Amendment Rules, 2026**, G.S.R. 789(E), 9 Sep 2026, in force 1 Jan 2027 | Notification text reproduced on TaxGuru ([link](https://taxguru.in/corporate-law/consumer-protection-commerce-amendment-rules-2026.html)), plus an SCC Online summary ([link](https://www.scconline.com/blog/post/2026/09/14/consumer-protection-e-commerce-amendment-rules-2026-explained/)). | **Not the gazette PDF.** It is a reproduction plus summaries. Pull the e-Gazette copy before quoting rule numbers to customers. |
| **Consumer Protection (E-Commerce) Rules, 2020**, G.S.R. 462(E) | Only as amended, through the two sources above. | Summaries only. |

Key facts from these texts:
- Annexure 1 of the Guidelines is stated to be **guidance and illustrations**, not a closed list. The binding prohibition is clause 4, and clause 3 applies the Guidelines to platforms, advertisers and sellers.
- **Rule 4(15)** requires a yearly self-audit against the 2023 Guidelines and a prominently displayed certificate. No method, format or auditor is prescribed.
- **Basket sneaking** has a carve-out: free samples and disclosed, necessary fees (delivery, gift wrapping, taxes) are not basket sneaking.
- **Drip pricing** has a marketplace carve-out for price changes caused by third-party sellers.

## Mapping

| # | Check (scanner id) | Legal source | What the scanner checks on public pages | Severity | Gaps / limits |
| --- | --- | --- | --- | --- | --- |
| 1 | False urgency (`false_urgency`) | Guidelines, Annex 1 item 1. Illustrations: fake "only N left / N people viewing"; an invented limited-time sale. | Viewer and "sold in last N hours" counters (**fix**). Countdown timers re-read after 2.5 s; one that restarts for a new visitor is **fix**, other ticking timers are **review**. "Only N left" and low-stock copy, and hurry copy, are **review**. | fix/review | Real stock or real sale end times can't be proven from outside, which is why those stay review. |
| 2 | Basket sneaking (`basket_sneaking`) | Annex 1 item 2. Illustrations: pre-ticked paid add-ons; a subscription added to a one-time booking; automatic insurance. | Pre-ticked paid add-ons such as insurance, protection, donation or warranty (**fix**). A subscription pre-selected instead of a one-time purchase (**fix** for a checkbox, **review** for a radio button). On Shopify, `/cart.js` items the shopper didn't add (**fix**). Pre-ticked gift wrap (**review**, because of the carve-out). | fix/review | On non-Shopify stores, items added by the cart itself are only caught when they're pre-ticked on the page. |
| 3 | Confirm shaming (`confirm_shaming`) | Annex 1 item 3. Illustration: "I will stay unsecured". | Decline buttons and links with guilt wording ("No thanks, I prefer paying full price"). | fix | English only; Hindi and Hinglish copy is not matched yet. |
| 4 | Forced action (`forced_action`) | Annex 1 item 4. Illustrations: forced newsletter sign-up to buy, a forced unrelated app, unnecessary personal data. | Pop-ups that ask for sign-up, phone or email "to continue / see / shop" (**fix** with no close button, **review** if closeable). **New:** page text like "Login to see prices" or "Download our app to buy" (**review**). | fix/review | Checkout-time data demands (Aadhaar, contact list) need the checkout walk planned for the paid audit. |
| 5 | Subscription trap (`subscription_trap`) | Annex 1 item 5: hard or hidden cancellation; payment details demanded for a free trial. | **Changed:** always reported as **not checked**, because cancellation sits behind a login. | not_checked | The earlier "subscription selected by default" check was overreach under this heading. It now sits under basket sneaking, which matches the illustration. |
| 6 | Interface interference (`interface_interference`) | Annex 1 item 6. Illustrations: faint "No" option; tiny or disguised close button; a close icon that opens an ad. | Large pop-ups with no visible close control (**fix**), or a close control under 20×20 px (**review**). A pre-ticked marketing-consent box is **review** (**changed** from fix, because it isn't an Annex 1 illustration). Other pre-ticked terms boxes are **review**. | fix/review | Faint "No" (contrast) and close-opens-ad aren't detected yet. Planned for the paid audit. |
| 7 | Bait and switch (`bait_and_switch`) | Annex 1 item 7 | Not checked (needs the advertised offer and the final order). | not_checked | Paid audit plus customer input. |
| 8 | Drip pricing (`drip_pricing`) | Annex 1 item 8: price raised or revealed after the first display. | A fee line in the cart (platform, convenience, handling, COD and similar) that the product page doesn't mention (**fix**), or does mention (**review**). Delivery fees are excluded, in line with the carve-out. | fix/review | Fees added on checkout pages need the checkout walk. |
| 9 | Disguised advertisement (`disguised_advertisement`) | Annex 1 item 9; Rules 4(12) (sponsored listings must be clearly identified). | A "Sponsored / Ad" label printed under 10 px (**review**). | review | Undisclosed influencer or "review" content can't be judged automatically; that needs a human. Rule 4(12) mostly bites on marketplaces. |
| 10 | Nagging (`nagging`) | Annex 1 item 10. Illustrations: repeated app-download, phone-number and notification requests. | A closed marketing pop-up that comes back in the same visit (**fix**). **New:** notification permission requested on load without a click (**review**). | fix/review | Repeated app-download banners are not separately counted yet. |
| 11 | Trick question (`trick_question`) | Annex 1 item 11: double negatives, mismatched answer labels. | Checkbox labels with two or more negations (**review**). | review | Mismatched yes/no labels aren't detected. |
| 12 | SaaS billing (`saas_billing`) | Annex 1 item 12 | Not checked (needs an account). | not_checked | n/a for most D2C stores. |
| 13 | Rogue malware (`rogue_malware`) | Annex 1 item 13 | Fake virus or alert text (**fix**). | fix | Downloads are never run. |
| D1 | 30-day prior price (`prior_price`) | Rules 4(13): show the prior price, defined as the lowest price in the preceding 30 days. | Struck-through prices are flagged **review**, since a single visit can't prove the 30-day low. | review | The Pro plan's price-history tracking is what can turn this into fix or pass. |
| D2 | Grievance officer (`grievance_officer`) | Rules 4(4)–(5) (2020, as amended): grievance officer's name, designation and contact displayed; 48-hour acknowledgement. | "Grievance officer / redressal / cell" on any visited page, or on up to 6 contact, privacy or terms pages. Missing = **fix**. | fix | Doesn't yet check that a name **and** contact are both present. The 48-hour SLA can't be checked. |
| D3 | Country of origin (`country_of_origin`) | Rules 7(1)(a) read with 6(5)(d), and 4(6) for imported goods (importer and full country of origin). | "Country of origin / Made in" on the product page. Missing = **review**. | review | Importer details for imported goods aren't checked separately. |
| D4 | **New:** Business details (`entity_details`) | Rules 4(2) as amended: legal name, principal geographic address, and customer-care and grievance contacts displayed prominently. | Legal-entity suffix (Pvt Ltd, LLP and similar), a PIN-code address, and a phone or email on the visited pages. Any missing = **review**. | review | It's a text heuristic; a person should confirm it. |

Duties in the 2026 amendment that are **not** scanner checks, and why:
- **Rule 4(11)(c)**, search-result manipulation, and the ranking disclosure: these apply to marketplaces and need ranking data.
- **Rule 5(6)**, express consent for using data for own brands, and **Rule 5(7)**, bundled fees: these are marketplace-only.
- **Rule 6(5)(j)**, GSTIN and MSME numbers: these are seller disclosures on marketplaces. A D2C check could be added if the advocate says the rule applies.

## What changed in the scanner because of this review

1. A pre-selected subscription moved from *subscription trap* to *basket sneaking*, matching the Annexure illustration. Subscription trap is now honestly "not checked".
2. A pre-ticked marketing-consent box went from **fix** to **review**. It isn't an Annexure 1 illustration, so we shouldn't call it a sure breach.
3. Pre-ticked gift wrap is now **review**, because gift wrapping is named in the basket-sneaking carve-out.
4. Added forced-action page text ("Login to see prices", "Download our app to buy").
5. Added nagging via notification-permission prompts on load.
6. Added check D4, business details (Rule 4(2)).
7. Every check in `packages/scanner/src/catalogue.ts` now has a `legal` field with its source.
