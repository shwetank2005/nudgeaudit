#!/usr/bin/env bash
# Nightly backup of NudgeAudit data: SQLite databases (consistent copies) and audit files, without secrets.
# Keeps 14 days in /var/backups/nudgeaudit. Copy that folder off the server now and then.
set -euo pipefail
DATA=/var/lib/nudgeaudit
OUT=/var/backups/nudgeaudit
STAMP=$(date +%F)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

for db in "$DATA"/*.db "$DATA"/*.sqlite; do
  [ -f "$db" ] || continue
  sqlite3 "$db" ".backup '$TMP/$(basename "$db").bak'"  # .bak so the *.db excludes below don't drop it
done
# Secrets (/etc/nudgeaudit/*.env) are NOT copied: the test-login key must never sit next to the
# database it decrypts. Keep a copy of those files in your password manager instead.
tar -czf "$OUT/nudgeaudit-$STAMP.tar.gz" --exclude='*.db' --exclude='*.sqlite' --exclude='*.db-*' --exclude='./quarterly' -C "$TMP" . -C "$DATA" .
chmod 600 "$OUT/nudgeaudit-$STAMP.tar.gz"
find "$OUT" -name 'nudgeaudit-*.tar.gz' -mtime +14 -delete
echo "$(date -Is) backup ok: $OUT/nudgeaudit-$STAMP.tar.gz"
