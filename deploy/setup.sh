#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 VPS for NudgeAudit (site + scanner on one box).
# Run as root:  curl -fsSL https://raw.githubusercontent.com/shwetank2005/nudgeaudit/<branch>/deploy/setup.sh | BRANCH=<branch> bash
# Safe to run again: it skips what is already done and never overwrites existing secrets.
set -euo pipefail

BRANCH="${BRANCH:-main}"
REPO="${REPO:-https://github.com/shwetank2005/nudgeaudit.git}"
APP=/opt/nudgeaudit
ETC=/etc/nudgeaudit
DATA=/var/lib/nudgeaudit
BACKUPS=/var/backups/nudgeaudit

log() { printf '\n== %s\n' "$*"; }

log "System packages, time zone, firewall"
export DEBIAN_FRONTEND=noninteractive
# A fresh server runs its first-boot updates in the background; wait for the package lock.
echo 'DPkg::Lock::Timeout "900";' > /etc/apt/apt.conf.d/90nudgeaudit-lock-wait
apt-get update -y
apt-get install -y ca-certificates curl gnupg git ufw fail2ban sqlite3 unattended-upgrades debian-keyring debian-archive-keyring apt-transport-https
timedatectl set-timezone Asia/Kolkata
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable
systemctl enable --now fail2ban

log "Node.js 22 and pnpm"
if ! command -v node >/dev/null || ! node -v | grep -q '^v22'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
corepack enable
corepack prepare pnpm@10.28.0 --activate

log "Caddy (HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

log "App user, folders and code"
id nudgeaudit >/dev/null 2>&1 || useradd --system --create-home --home-dir /home/nudgeaudit --shell /usr/sbin/nologin nudgeaudit
mkdir -p "$ETC" "$DATA" "$BACKUPS"
chown nudgeaudit:nudgeaudit "$DATA"
chgrp nudgeaudit "$ETC"
chmod 750 "$ETC" "$DATA" "$BACKUPS"
if [ ! -d "$APP/.git" ]; then
  git clone --branch "$BRANCH" "$REPO" "$APP"
fi
chown -R nudgeaudit:nudgeaudit "$APP"

log "Secrets (generated once, kept on later runs)"
if [ ! -f "$ETC/scanner.env" ]; then
  KEY=$(openssl rand -hex 32)
  sed -e "s/^SCANNER_API_KEY=.*/SCANNER_API_KEY=$KEY/" \
      -e "s/^ACCOUNT_SECRET=.*/ACCOUNT_SECRET=$(openssl rand -hex 32)/" \
      "$APP/deploy/scanner.env.example" > "$ETC/scanner.env"
  sed -e "s/^SCANNER_API_KEY=.*/SCANNER_API_KEY=$KEY/" "$APP/deploy/web.env.example" > "$ETC/web.env"
fi
chown root:nudgeaudit "$ETC"/*.env
chmod 640 "$ETC"/*.env

log "Build"
BRANCH="$BRANCH" bash "$APP/deploy/update.sh" --no-restart

log "Chromium for the scanner"
sudo -u nudgeaudit env PLAYWRIGHT_BROWSERS_PATH="$APP/.browsers" bash -c "cd $APP/packages/scanner && npx playwright install chromium"
(cd "$APP/packages/scanner" && npx playwright install-deps chromium)

log "Services"
install -m 644 "$APP/deploy/nudgeaudit-scanner.service" /etc/systemd/system/
install -m 644 "$APP/deploy/nudgeaudit-web.service" /etc/systemd/system/
install -m 644 "$APP/deploy/Caddyfile" /etc/caddy/Caddyfile
systemctl daemon-reload
systemctl enable --now nudgeaudit-scanner nudgeaudit-web
systemctl reload caddy || systemctl restart caddy

log "Nightly backup and the 3-monthly re-scan job"
install -m 755 "$APP/deploy/backup.sh" /usr/local/bin/nudgeaudit-backup
cat > /etc/cron.d/nudgeaudit <<CRON
# Daily 02:30 IST: back up the databases and audit files (keeps 14 days).
30 2 * * * root /usr/local/bin/nudgeaudit-backup >> /var/log/nudgeaudit-backup.log 2>&1
# Daily 03:00 IST: run any Pro store's automatic re-scan that is due (every 91 days).
0 3 * * * nudgeaudit cd $APP/packages/scanner && set -a && . $ETC/scanner.env && set +a && PLAYWRIGHT_BROWSERS_PATH=$APP/.browsers node --disable-warning=ExperimentalWarning dist/cli.js admin quarterly >> $DATA/quarterly.log 2>&1
# Daily 04:00 IST: delete data past the privacy policy's limits (free scans 90 days, IPs 30 days, paid files 15 months).
0 4 * * * nudgeaudit cd $APP/packages/scanner && set -a && . $ETC/scanner.env && set +a && node --disable-warning=ExperimentalWarning dist/cli.js admin purge >> $DATA/purge.log 2>&1
CRON

log "Done"
sleep 3
curl -fsS -o /dev/null -w 'scanner %{http_code}\n' http://127.0.0.1:8787/healthz || echo "scanner not answering yet"
curl -fsS -o /dev/null -w 'website %{http_code}\n' http://127.0.0.1:3000/ || echo "website not answering yet"
echo "Secrets are in $ETC (scanner.env, web.env). Add RESEND_API_KEY to scanner.env, then: systemctl restart nudgeaudit-scanner"
