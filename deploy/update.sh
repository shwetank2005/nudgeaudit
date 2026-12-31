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

# Keep the backup script and the daily jobs in step with the repo (older installs lack the purge job).
install -m 755 "$APP/deploy/backup.sh" /usr/local/bin/nudgeaudit-backup
if [ -f /etc/cron.d/nudgeaudit ] && ! grep -q "admin purge" /etc/cron.d/nudgeaudit; then
  cat >> /etc/cron.d/nudgeaudit <<CRON
# Daily 04:00 IST: delete data past the privacy policy's limits (free scans 90 days, IPs 30 days, paid files 15 months).
0 4 * * * nudgeaudit cd $APP/packages/scanner && set -a && . $ETC/scanner.env && set +a && node --disable-warning=ExperimentalWarning dist/cli.js admin purge >> /var/lib/nudgeaudit/purge.log 2>&1
CRON
  echo "Added the daily purge job"
fi

# Watcher: alert when the site or scanner stops answering (every 10 minutes) and a daily summary at 09:00 IST.
if [ -f /etc/cron.d/nudgeaudit ] && ! grep -q "watch.mjs" /etc/cron.d/nudgeaudit; then
  cat >> /etc/cron.d/nudgeaudit <<CRON
*/10 * * * * root set -a && . $ETC/scanner.env && set +a && node --disable-warning=ExperimentalWarning $APP/deploy/watch.mjs check >> /var/lib/nudgeaudit/watch.log 2>&1
30 3 * * * root set -a && . $ETC/scanner.env && set +a && node --disable-warning=ExperimentalWarning $APP/deploy/watch.mjs digest >> /var/lib/nudgeaudit/watch.log 2>&1
CRON
  echo "Added the watcher jobs"
fi

if [ "${1:-}" != "--no-restart" ]; then
  systemctl restart nudgeaudit-scanner nudgeaudit-web
  sleep 4
  curl -fsS -o /dev/null -w 'scanner %{http_code}\n' http://127.0.0.1:8787/healthz
  curl -fsS -o /dev/null -w 'website %{http_code}\n' http://127.0.0.1:3000/
fi
