#!/bin/sh
# Tells the editor that something is waiting. Hourly from cron, on a Google Cloud VM whose service account may only
# write logs. An alert on the log "manifesto-attention" turns each entry into an email (docs/launch-runbook.md).
# Only numbers leave the server, never a text, an id or anything about a person.
#   attention.sh          report new comment reports at once, everything else once a day
#   attention.sh --test   send the current numbers now
set -eu
cd "$(dirname "$0")/.."
STATE=/var/lib/manifesto-attention
DAILY_HOUR=07

COUNTS=$(docker compose exec -T app node --no-warnings -e '
const { DatabaseSync } = require("node:sqlite");
const db = new DatabaseSync("/data/manifesto.sqlite", { readOnly: true });
const n = (sql, ...a) => db.prepare(sql).get(...a).n;
const day = new Date(Date.now() - 864e5).toISOString();
console.log(
  n("SELECT COUNT(*) AS n FROM comment_reports WHERE decision IS NULL"),
  // GitHub tells the owner about published ones itself. Counted here: private ones, those still waiting to be
  // published, and withdrawn issues that only the owner can delete.
  n("SELECT (SELECT COUNT(*) FROM suggestions WHERE status = ? AND github_issue IS NULL) + (SELECT COUNT(*) FROM github_removals WHERE blanked IS NOT NULL) AS n", "under-review"),
  n("SELECT COUNT(*) AS n FROM comments WHERE created >= ?", day));
' </dev/null)
set -- "${1:-}" $COUNTS
REPORTS=$2 SUGGESTIONS=$3 COMMENTS=$4

LAST=$(cat "$STATE" 2>/dev/null || echo 0)
echo "$REPORTS" > "$STATE"
if [ "$1" != "--test" ] && [ "$REPORTS" -le "$LAST" ]; then
  [ "$(date -u +%H)" = "$DAILY_HOUR" ] || exit 0
  [ $((REPORTS + SUGGESTIONS + COMMENTS)) -gt 0 ] || exit 0
fi

META=http://metadata.google.internal/computeMetadata/v1
PROJECT=$(curl -sf -H 'Metadata-Flavor: Google' "$META/project/project-id")
TOKEN=$(curl -sf -H 'Metadata-Flavor: Google' "$META/instance/service-accounts/default/token" | sed 's/.*"access_token":"\([^"]*\)".*/\1/')
# The header goes through standard input, so the token never shows in the process list.
printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" | curl -sf -K - -o /dev/null -H 'Content-Type: application/json' \
  https://logging.googleapis.com/v2/entries:write -d "{\"entries\":[{\"logName\":\"projects/$PROJECT/logs/manifesto-attention\",\"resource\":{\"type\":\"global\"},\"severity\":\"NOTICE\",\"jsonPayload\":{\"reports\":\"$REPORTS\",\"suggestions\":\"$SUGGESTIONS\",\"comments\":\"$COMMENTS\"}}]}"
echo "$(date -u +%FT%TZ) sent: reports=$REPORTS suggestions=$SUGGESTIONS comments=$COMMENTS"
