#!/bin/bash
# RecallVET monitoring, run on the host (it must alert even when the containers are down):
#   */5 * * * * bash /home/ubuntu/recallvet/docker/scripts/monitor.sh >> /home/ubuntu/recallvet-monitor.log 2>&1
#
# Checks the public sites, the API and its database, last night's backup and disk usage.
# E-mails ALERT_EMAIL (default SMTP_FROM) through the Postmark API when a check starts failing,
# every REPEAT_HOURS while it keeps failing, and once when it recovers.
# `monitor.sh --test` sends a test e-mail and exits.
set -u

DIR="$(cd "$(dirname "$0")/../.." && pwd)"
ENV_FILE="$DIR/.env"
STATE_DIR="${MONITOR_STATE_DIR:-$HOME/.recallvet-monitor}"
REPEAT_HOURS=12
DISK_MAX_PERCENT=85
BACKUP_MAX_HOURS=26

env_value() { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- | sed -e 's/^["'\'']//' -e 's/["'\'']$//'; }
SMTP_HOST="$(env_value SMTP_HOST)"
POSTMARK_TOKEN="$(env_value SMTP_PASS)"
FROM="$(env_value SMTP_FROM)"
TO="$(env_value ALERT_EMAIL)"
TO="${TO:-$FROM}"

mkdir -p "$STATE_DIR"
now=$(date +%s)
stamp() { date '+%Y-%m-%d %H:%M'; }

send_mail() { # subject, body
  if [[ "$SMTP_HOST" != *postmarkapp.com* || -z "$POSTMARK_TOKEN" || -z "$TO" ]]; then
    echo "$(stamp) cannot e-mail (Postmark not configured): $1"
    return 1
  fi
  local payload
  payload=$(python3 -c 'import json,sys; print(json.dumps({"From": sys.argv[1], "To": sys.argv[2], "Subject": sys.argv[3], "TextBody": sys.argv[4], "MessageStream": "outbound"}))' \
    "$FROM" "$TO" "$1" "$2")
  if curl -fsS --max-time 20 -o /dev/null https://api.postmarkapp.com/email \
      -H "Accept: application/json" -H "Content-Type: application/json" \
      -H "X-Postmark-Server-Token: $POSTMARK_TOKEN" -d "$payload"; then
    echo "$(stamp) e-mail sent to $TO: $1"
  else
    echo "$(stamp) e-mail FAILED: $1"
    return 1
  fi
}

if [ "${1:-}" = "--test" ]; then
  send_mail "RecallVET - test des alertes" "Ceci est un test du script de surveillance de RecallVET ($(hostname), $(stamp))."
  exit $?
fi

# ── Checks: each prints nothing when OK, a one-line reason otherwise ──
http_check() { # url
  local code
  for attempt in 1 2; do
    code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 15 "$1")
    [ "$code" = "200" ] && return 0
    [ $attempt = 1 ] && sleep 20 # a deploy recreates the containers: give it a moment
  done
  echo "$1 répond HTTP $code"
}

check_api() { http_check "https://api.recallvet.com/api/health?deep=1"; }
check_admin() { http_check "https://app.recallvet.com"; }
check_website() { http_check "https://www.recallvet.com"; }

check_backup() {
  local latest
  latest=$(find "$DIR/backups/mysql" -name '*.sql.gz' -mmin -$((BACKUP_MAX_HOURS * 60)) 2>/dev/null | head -1)
  [ -n "$latest" ] && return 0
  echo "aucune sauvegarde de la base depuis plus de ${BACKUP_MAX_HOURS} h (dernière : $(ls -t "$DIR/backups/mysql" 2>/dev/null | head -1))"
}

check_disk() {
  local used
  used=$(df --output=pcent / | tail -1 | tr -dc '0-9')
  [ "$used" -lt "$DISK_MAX_PERCENT" ] && return 0
  echo "disque rempli à ${used}% (seuil ${DISK_MAX_PERCENT}%) — $(df -h --output=avail / | tail -1 | tr -d ' ') libres"
}

declare -A LABELS=(
  [api]="API (api.recallvet.com + base de données)"
  [admin]="Application (app.recallvet.com)"
  [website]="Site public (www.recallvet.com)"
  [backup]="Sauvegarde quotidienne"
  [disk]="Espace disque"
)

problems=""
recovered=""
for name in api admin website backup disk; do
  reason=$("check_$name")
  state="$STATE_DIR/$name"
  if [ -n "$reason" ]; then
    last=$(cat "$state" 2>/dev/null || echo 0)
    if [ $((now - last)) -ge $((REPEAT_HOURS * 3600)) ]; then
      [ "$last" = 0 ] && tag="PANNE" || tag="TOUJOURS EN PANNE"
      problems+="- [$tag] ${LABELS[$name]} : $reason"$'\n'
      echo "$now" > "$state"
    fi
  elif [ -f "$state" ]; then
    recovered+="- [RÉTABLI] ${LABELS[$name]}"$'\n'
    rm -f "$state"
  fi
done

if [ -n "$problems" ]; then
  send_mail "RecallVET - ALERTE production" "Problème(s) détecté(s) sur $(hostname) le $(stamp) :

${problems}${recovered:+
Rétabli(s) :
$recovered}
Prochain rappel dans ${REPEAT_HOURS} h si le problème persiste."
elif [ -n "$recovered" ]; then
  send_mail "RecallVET - Production rétablie" "Rétabli(s) sur $(hostname) le $(stamp) :

$recovered"
fi
date +%s > "$STATE_DIR/last_run"
