# Paid audit: covering the checks a public scan cannot see

A crawl of public pages cannot reach three of the 13 patterns. The paid audit
covers them with a store questionnaire and a reviewer's own tests, so the final
self-audit statement has no "not checked" rows.

| Check | Why the scan can't see it | How the paid audit covers it |
|---|---|---|
| Subscription trap | Cancellation sits inside a customer account | Questionnaire. If the store sells subscriptions or free trials, the reviewer logs in with the store's test login and tries to cancel, capturing each step |
| Bait and switch | Needs the ad the buyer clicked and the order they got | Reviewer opens 2-3 of the store's live ads or offers, follows them to the product, and compares the advertised product and price with the product page and the cart |
| SaaS billing | Renewals happen inside an account over time | Questionnaire. If the store has auto-renewing plans or trials, the reviewer checks the renewal disclosure before sign-up and the renewal settings in the test account |

## Rules the tool enforces (`src/manual.ts`)

- A store declaration can only mark a check **not applicable**, and only when the questionnaire is signed by a named person.
- Every other manual result needs a **reviewer test with at least one evidence file** (screenshot).
- A "fix" or "review" result needs a note saying what was seen.
- A manual "pass" cannot override an issue the scan found. That needs a re-scan.
- Anything left uncovered stays "not checked", and the statement stays **DRAFT · NOT YET ISSUABLE**.
- **Checkout.** We never enter checkout, so basket sneaking and drip pricing are seen only up to the cart. They stay passed only with the store's signed "No" to question 4 below. A "Yes" makes drip pricing a review item; no answer leaves both "not checked".
- **Review items.** A "review" check closes only when the **reviewer agrees it is not a dark pattern**, with a reason (at least 20 characters) and an evidence file, under `reviewed` in `manual-checks.json`, e.g. `"false_urgency": { "reason": "Stock labels match live inventory; stock report checked.", "evidence": ["manual/stock.png"] }`. The store's word alone never closes one. The reason prints on that finding's page. Never for a "fix" check: that needs a re-scan.
- **The bold declaration** ("does not use any of the dark patterns listed in Annexure 1") prints only on a final statement with no open review items.
- A final statement also needs pages tested on **desktop and mobile**, and the store's **legal name**.

## Store questionnaire

Signed by a director or the person responsible for the website.

1. Do you sell any subscription, membership or auto-replenish plan? (yes/no)
2. Do you offer free trials? Do they ask for card or UPI details? (yes/no)
3. Do any of your plans renew automatically? (yes/no)
4. Does your checkout add any fee, charge or item that the shopper has not already seen in the cart? (yes/no)
5. Do you run paid ads or offers that link to your store? Share 2-3 current ad links or screenshots.
6. If you answered yes to 1-3: create a **test customer account** on your store for NudgeAudit, with an active test subscription we can try to cancel. Share it through your NudgeAudit account (never by email or chat). We delete it when the audit is delivered.
7. Name and designation of the person signing.

## Reviewer steps

1. Put evidence screenshots in `<scan dir>/manual/`.
2. Write `manual-checks.json` (example: `packages/scanner/examples/manual-checks.example.json`).
3. Run `pnpm --filter @nudgeaudit/scanner exec tsx src/cli.ts pdf <scan dir> --manual manual-checks.json`.
4. The command prints any entries it ignored and why. Fix them and run it again until "not checked" is 0.

## Second check before every delivery (required)

The site and Terms promise that every finding in a paid report is checked again against its saved screenshot before the report goes out. Do this for every paid report, before `admin deliver`:

1. Open each finding's saved screenshot next to its finding page in `report.pdf`.
2. Confirm the screenshot shows what the finding says (the right element, page, device and date), and that the wording, rule and count match.
3. A finding the screenshot does not support is removed or turned into a "review" item with a note, then the PDF is rebuilt.
4. Note in the delivery log that the second check was done, how many findings were checked, and any changes.

Don't tell a store that a person checks findings unless one actually did for that report. If a store asks how findings are checked, answer truthfully.

## Store accounts

Stores sign in at `/login` with an emailed one-time link (15 minutes), then:

1. **Add the store and prove ownership.** Either the sign-in email is at the store's domain, or the store adds `<meta name="nudgeaudit-verify" content="…">` to its home page and presses "Check now". No audit can start before this.
2. **Answer the questionnaire** (signed, with a confirmation box).
3. **Share a test customer login**, only if they sell subscriptions, trials or auto-renewing plans. It is encrypted with `ACCOUNT_SECRET`, never sent back to the browser, every reviewer read is logged, and it is wiped on delivery (or when the store presses "Delete it now").
4. **Download** the report, statement and badge once delivered.

Reviewer commands (on the server, with `DATA_DIR` and `ACCOUNT_SECRET` set):

- `admin audits`: list audits and what each is waiting on
- `admin manual-json <auditId>`: questionnaire as a `manual-checks.json` starting point
- `admin test-login <auditId>`: show the test login (logged)
- `admin deliver <auditId> <scanDir>`: publish report.pdf, certificate.pdf, badge.svg to the store's account and wipe the test login

Not built yet: payment (Razorpay) before an audit starts, and an email when an audit is delivered.
