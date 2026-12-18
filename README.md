# NudgeAudit

Dark-pattern self-audit for Indian D2C and e-commerce stores, ahead of the yearly self-audit duty in the Consumer Protection (E-Commerce) Amendment Rules 2026 (in force 1 January 2027).

```
packages/scanner   Playwright crawler, 17 checks (13 patterns + 4 duties; see docs/legal-mapping.md), batch runner, free-scan API (Node 22, TypeScript)
apps/web           Landing page and free-scan UI (Next.js 16, Tailwind 4, shadcn/ui)
deploy/            one-VPS setup: setup.sh, update.sh, backup.sh, systemd units, Caddyfile, env templates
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

- **One VPS (site + scanner):** Ubuntu 24.04. As root: `curl -fsSL https://raw.githubusercontent.com/shwetank2005/nudgeaudit/<branch>/deploy/setup.sh | BRANCH=<branch> bash`. It installs Node 22, pnpm, Caddy (HTTPS for nudgeaudit.in), Chromium, both systemd services, a nightly backup (02:30 IST) and the 3-monthly re-scan job (03:00 IST), and generates the secrets in /etc/nudgeaudit. Later releases: `bash /opt/nudgeaudit/deploy/update.sh`. `NEXT_PUBLIC_FREE_SCAN=off` in web.env pauses the public free scan.
