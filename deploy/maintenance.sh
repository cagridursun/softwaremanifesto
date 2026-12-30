#!/bin/sh
# Daily: delete expired records, then write an encrypted backup. Run it from cron (see docs/launch-runbook.md).
set -eu
cd "$(dirname "$0")"
umask 077

editor() { docker compose run --rm -T editor "$@"; }

editor purge

AGE_RECIPIENT=$(sed -n 's/^AGE_RECIPIENT=//p' .env | tr -d "\"' \r")
if [ -z "$AGE_RECIPIENT" ] || ! command -v age >/dev/null; then
  echo "No backup made: install age and set AGE_RECIPIENT in deploy/.env." >&2
  exit 1
fi

# Writes backups/manifesto-<time>.sqlite and deletes copies older than backup.retentionDays.
editor backup /backups
for file in backups/manifesto-*.sqlite; do
  [ -e "$file" ] || continue
  age -r "$AGE_RECIPIENT" -o "$file.part" "$file"
  mv "$file.part" "$file.age"
  rm -f "$file"
done
