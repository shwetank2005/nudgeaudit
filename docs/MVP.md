# NudgeAudit MVP (free scan 18 Dec, paid audits 22 Dec 2026)

## What ships in this PR

| Piece | Where | Status |
| --- | --- | --- |
| Scanner engine (crawl, 17 checks, screenshots, score) | `packages/scanner/src/scan.ts`, `analyze.ts`, `detectors/inpage.js` | Done, tested on a fixture store |
| Overnight batch for the 300-store outreach | `packages/scanner/src/batch.ts` (`pnpm batch`) | Done |
| Free-scan API (queue, SQLite, email gate, screenshots) | `packages/scanner/src/server.ts` (`pnpm scanner:serve`) | Done |
| Landing page + free-scan page | `apps/web` (Next.js 16, Tailwind 4, shadcn-style components) | Done |
| Paid audit: checkout walk, PDF report, certificate page, Razorpay | — | Next PR (17–22 Dec) |
| Claude vision layer for findings rules can't see | — | After 22 Dec |

## How a scan works

1. Normalise the URL, refuse private/internal addresses (SSRF guard), read robots.txt for `NudgeAuditBot`.
2. Desktop context: home → collection → product → add one item → cart. Mobile (iPhone 13) context repeats home → product → cart in a fresh session.
3. On each page an in-page script (`detectors/inpage.js`) collects signals: urgency and viewer-count copy, countdowns, low-stock text, confirm-shaming buttons, pre-ticked checkboxes, double-negative labels, large pop-ups and their close buttons, struck-through prices, fee lines, sponsored labels, fake-alert text, grievance and country-of-origin text.
4. `analyze.ts` turns signals into findings (`fix` = strong signal, `review` = needs a human) and a 17-row check table: the 13 patterns plus prior price, grievance officer, country of origin and business details. Each check is mapped to its legal source in `docs/legal-mapping.md`.
5. Cross-page checks: a countdown is re-read after 2.5 s (ticking or not) and compared across a fresh visitor session (resets = fake deadline, `fix`); cart fee lines not mentioned on the product page = drip pricing; on Shopify, `/cart.js` items other than the one we added = basket sneaking; a closed marketing pop-up that comes back = nagging.
6. Each finding gets a cropped JPEG with the element outlined. Score = 100 − 15 per `fix` check − 5 per `review` check.

Safety: every request goes through a route filter that aborts checkout/payment URLs (`/checkout`, GoKwik, Shiprocket, Razorpay, Shopify checkout, …) and private IPs. No form is ever submitted; on Shopify, add-to-cart uses `/cart/add.js`.

Honesty: Bait and switch and SaaS billing are reported as **not checked** rather than passed, because a public crawl can't see them.

## Modes

- `quick` (free scan): desktop home + product, ~40–70 s.
- `full` (batch/outreach): all four page types, desktop + mobile, ~2–3 min.

## Running the 300-store batch

```bash
pnpm install && pnpm --filter @nudgeaudit/scanner exec playwright install --with-deps chromium
pnpm batch /path/to/scan-urls-batch1.csv -c 10 -o results/batch1   # resumable: re-run the same command after a crash
pnpm batch /path/to/scan-urls-batch1.csv -o results/batch1 --retry-failed
```

Input: any CSV with a `url`/`website`/`domain` column; `brand` and `priority` are used if present (priority A first).
Output in `results/batch1/`: `summary.csv` (brand, url, status, platform, score, band, counts, top finding, screenshot path, error — ready to paste into the tracker), `review.html` (open locally, tick each finding you have confirmed by eye, export the confirmed list as CSV), and `stores/<host>/result.json` + `shots/`.

Sizing: each Chromium context is ~150–300 MB. 10 in parallel wants **4 vCPU / 8 GB**; on a 2 vCPU / 4 GB box use `-c 5` (300 stores still finish in about 2–3 hours).

## Not verified yet

- **No real store has been scanned.** The build environment's network blocks store domains, so detectors are tested only against `test/fixtures/store`. Run `pnpm scan <store>` on 10 stores from batch 1 first and tune false positives before the overnight run.
- Selector heuristics for collection/product/cart discovery on custom (non-Shopify, non-Woo) stores.
