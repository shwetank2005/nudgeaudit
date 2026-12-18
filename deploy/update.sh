#!/usr/bin/env bash
# Pull the latest code, build, and restart. Run as root on the VPS:  bash /opt/nudgeaudit/deploy/update.sh
set -euo pipefail
APP=/opt/nudgeaudit
ETC=/etc/nudgeaudit
BRANCH="${BRANCH:-$(sudo -u nudgeaudit git -C "$APP" rev-parse --abbrev-ref HEAD)}"

# Older installs: MAIL_FROM must be quoted for the shell (cron) to read scanner.env.
sed -i -E 's/^MAIL_FROM=([^"].*<.*>)$/MAIL_FROM="\1"/' "$ETC/scanner.env"
sudo -u nudgeaudit git -C "$APP" fetch origin "$BRANCH"
sudo -u nudgeaudit git -C "$APP" checkout "$BRANCH"
sudo -u nudgeaudit git -C "$APP" reset --hard "origin/$BRANCH"
sudo -u nudgeaudit bash -c "cd $APP && pnpm install --frozen-lockfile && pnpm --filter @nudgeaudit/scanner build"
# NEXT_PUBLIC_* values are baked into the site at build time, so build with web.env loaded.
sudo -u nudgeaudit bash -c "set -a && . $ETC/web.env && set +a && cd $APP && pnpm --filter @nudgeaudit/web build"
echo "Built $(sudo -u nudgeaudit git -C "$APP" log --oneline -1)"

if [ "${1:-}" != "--no-restart" ]; then
  systemctl restart nudgeaudit-scanner nudgeaudit-web
  sleep 4
  curl -fsS -o /dev/null -w 'scanner %{http_code}\n' http://127.0.0.1:8787/healthz
  curl -fsS -o /dev/null -w 'website %{http_code}\n' http://127.0.0.1:3000/
fi
