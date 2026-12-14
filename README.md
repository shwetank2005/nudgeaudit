# NudgeAudit

Dark-pattern self-audit for Indian D2C and e-commerce stores, ahead of the yearly self-audit duty in the Consumer Protection (E-Commerce) Amendment Rules 2026 (in force 1 January 2027).

```
packages/scanner   Playwright crawler, 17 checks (13 patterns + 4 duties; see docs/legal-mapping.md), batch runner, free-scan API (Node 22, TypeScript)
apps/web           Landing page and free-scan UI (Next.js 16, Tailwind 4, shadcn/ui)
deploy/            systemd unit, env template and Caddyfile for the scanner VPS
docs/MVP.md        What the MVP does, how a scan works, how to run the 300-store batch
```

## Quick start

```bash
pnpm install
pnpm --filter @nudgeaudit/scanner exec playwright install --with-deps chromium

pnpm scan yourstore.in                 # one store, full mode, prints findings
pnpm batch stores.csv -c 10            # many stores, writes summary.csv + review.html
pnpm test                              # unit tests + an end-to-end scan of a fixture store

# Free scan locally
SCANNER_API_KEY=dev pnpm scanner:serve                                   # :8787
cp apps/web/.env.example apps/web/.env.local  # set SCANNER_API_KEY=dev
pnpm web:dev                                                             # :3000
```

## Deploy

- **Web:** Vercel, root `apps/web`. Env: `SCANNER_URL`, `SCANNER_API_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_CONTACT_EMAIL`.
- **Scanner:** one Ubuntu VPS (4 vCPU / 8 GB for 10 parallel batch scans). `pnpm install && pnpm build`, `playwright install --with-deps chromium`, then `deploy/nudgeaudit-scanner.service` behind `deploy/Caddyfile`. Only the web app talks to it, with the shared API key.
