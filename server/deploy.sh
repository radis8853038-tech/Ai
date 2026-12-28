#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/myquasar.ru}"
SERVER_DIR="$APP_DIR/server"
SERVICE_NAME="${QUASAR_SERVICE_NAME:-quasar-api}"
STATE_FILE="${QUASAR_DEPLOY_STATE:-/var/lock/quasar-deploy.state}"
LOCK_FILE="${QUASAR_DEPLOY_LOCK:-/var/lock/quasar-deploy.lock}"

if [[ "${QUASAR_DEPLOY_LOCKED:-0}" != "1" ]]; then
    QUASAR_DEPLOY_LOCKED=1 exec flock -n "$LOCK_FILE" "$0" "$@"
fi

cd "$APP_DIR"
current_head="$(git rev-parse HEAD)"
current_package="$(git rev-parse HEAD:server/package.json 2>/dev/null || true)"
current_lock="$(git rev-parse HEAD:server/package-lock.json 2>/dev/null || true)"
last_head=""
last_package=""
last_lock=""
if [[ -f "$STATE_FILE" ]]; then
    IFS=$'\t' read -r last_head last_package last_lock < "$STATE_FILE" || true
fi
if [[ "$last_head" == "$current_head" ]]; then
    exit 0
fi

if [[ "$last_package" != "$current_package" || "$last_lock" != "$current_lock" ]]; then
    cd "$SERVER_DIR"
    npm install --omit=dev --no-audit --no-fund
fi
systemctl restart "$SERVICE_NAME"
if [[ ${EUID} -eq 0 && -d /etc/nginx/snippets ]] && command -v nginx >/dev/null 2>&1; then
    if ! cmp -s "$SERVER_DIR/nginx-api.conf" /etc/nginx/snippets/myquasar-api.conf; then
        install -m 644 "$SERVER_DIR/nginx-api.conf" /etc/nginx/snippets/myquasar-api.conf
        nginx -t
        systemctl reload nginx
    fi
fi
printf '%s\t%s\t%s\n' "$current_head" "$current_package" "$current_lock" > "$STATE_FILE"
