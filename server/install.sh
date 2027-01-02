#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/myquasar.ru}"
SERVER_DIR="$APP_DIR/server"
DATA_DIR="${QUASAR_DATA_DIR:-/var/lib/myquasar-data}"
if [[ "${DATA_DIR}" == "${APP_DIR}" || "${DATA_DIR}" == "${APP_DIR}/"* ]]; then
    echo "Database directory must be outside ${APP_DIR}." >&2
    exit 1
fi
SERVICE_NAME="quasar-api"
NGINX_SNIPPET="/etc/nginx/snippets/myquasar-api.conf"
NGINX_SECURITY_SNIPPET="/etc/nginx/snippets/myquasar-security.conf"

if [[ ${EUID} -ne 0 ]]; then
    echo "Run this installer as root." >&2
    exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl gnupg nginx cron util-linux
node_major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if [[ "${node_major}" -lt 20 ]]; then
    curl -fsSL https://deb.nodesource.com/setup_20.x -o /tmp/quasar-nodesource-setup.sh
    bash /tmp/quasar-nodesource-setup.sh
    rm -f /tmp/quasar-nodesource-setup.sh
fi
if ! command -v node >/dev/null 2>&1; then
    echo "Node.js 20+ is required." >&2
    exit 1
fi
if ! command -v npm >/dev/null 2>&1; then
    apt-get install -y npm
fi

if ! id quasar-api >/dev/null 2>&1; then
    useradd --system --home-dir "${DATA_DIR}" --shell /usr/sbin/nologin quasar-api
fi
install -d -o quasar-api -g quasar-api -m 700 "${DATA_DIR}"
chown -R quasar-api:quasar-api "${DATA_DIR}"
find "${DATA_DIR}" -type d -exec chmod 700 {} +
find "${DATA_DIR}" -type f -exec chmod 600 {} +

cd "${SERVER_DIR}"
npm install --omit=dev --no-audit --no-fund
NODE_BIN="$(command -v node)"

cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Quasar API
After=network.target

[Service]
Type=simple
User=quasar-api
Group=quasar-api
WorkingDirectory=${SERVER_DIR}
ExecStart=${NODE_BIN} ${SERVER_DIR}/server.js
Restart=on-failure
RestartSec=5
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=3000
Environment=QUASAR_DATA_DIR=${DATA_DIR}
Environment=WEB_ROOT=${APP_DIR}
Environment=TRUST_PROXY=true
EnvironmentFile=-/etc/quasar-api.env
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=${DATA_DIR}

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
systemctl restart "${SERVICE_NAME}"
chmod 755 "${SERVER_DIR}/deploy.sh"

cat > /etc/systemd/system/quasar-deploy.service <<EOF
[Unit]
Description=Quasar post-deploy tasks

[Service]
Type=oneshot
User=root
ExecStart=${SERVER_DIR}/deploy.sh
EOF

cat > /etc/systemd/system/quasar-deploy.path <<EOF
[Unit]
Description=Run Quasar deploy when main changes

[Path]
PathChanged=${APP_DIR}/.git/refs/heads/main
Unit=quasar-deploy.service

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now quasar-deploy.path

install -d -m 755 /etc/nginx/snippets
install -m 644 "${SERVER_DIR}/nginx-api.conf" "${NGINX_SNIPPET}"
install -m 644 "${SERVER_DIR}/nginx-security.conf" "${NGINX_SECURITY_SNIPPET}"
NGINX_SITE=""
for candidate in /etc/nginx/sites-available/myquasar.ru /etc/nginx/sites-enabled/myquasar.ru /etc/nginx/sites-available/myquasar.ru.conf; do
    if [[ -f "${candidate}" ]]; then
        NGINX_SITE="${candidate}"
        break
    fi
done

if [[ -z "${NGINX_SITE}" ]]; then
    NGINX_SITE="/etc/nginx/sites-available/myquasar.ru"
    cat > "${NGINX_SITE}" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name myquasar.ru;
    root ${APP_DIR};
    index index.html;
    include ${NGINX_SECURITY_SNIPPET};
    include ${NGINX_SNIPPET};
    location / {
        try_files \$uri \$uri/ /index.html;
    }
}
EOF
    ln -sfn "${NGINX_SITE}" /etc/nginx/sites-enabled/myquasar.ru
else
    nginx_includes=()
    if ! grep -q 'myquasar-security.conf' "${NGINX_SITE}" && ! grep -q 'worker.js' "${NGINX_SITE}"; then
        nginx_includes+=("${NGINX_SECURITY_SNIPPET}")
    fi
    if ! grep -q 'myquasar-api.conf' "${NGINX_SITE}" && ! grep -qE 'location[[:space:]]+/api/' "${NGINX_SITE}"; then
        nginx_includes+=("${NGINX_SNIPPET}")
    fi
    if [[ ${#nginx_includes[@]} -gt 0 ]]; then
        cp -a "${NGINX_SITE}" "${NGINX_SITE}.pre-quasar-api"
        server_line="$(grep -n -m1 -E '^[[:space:]]*server[[:space:]]*\{' "${NGINX_SITE}" | cut -d: -f1 || true)"
        if [[ -z "${server_line}" ]]; then
            echo "Could not find a server block in ${NGINX_SITE}." >&2
            exit 1
        fi
        for snippet in "${nginx_includes[@]}"; do
            sed -i "${server_line}a\\    include ${snippet};" "${NGINX_SITE}"
        done
    fi
fi

nginx -t
systemctl reload nginx

HOOK_DIR="${APP_DIR}/.git/hooks"
if [[ -d "${HOOK_DIR}" ]]; then
    HOOK="${HOOK_DIR}/post-merge"
    BACKUP="${HOOK}.quasar-api-backup"
    if [[ -f "${HOOK}" && ! -f "${BACKUP}" ]]; then
        mv "${HOOK}" "${BACKUP}"
    fi
    if [[ -f "${BACKUP}" ]] && grep -qF "${BACKUP}" "${BACKUP}"; then
        mv "${BACKUP}" "${BACKUP}.recursive-disabled-$(date +%Y%m%d%H%M%S)"
    fi
    cat > "${HOOK}" <<EOF
#!/usr/bin/env bash
set -euo pipefail
if [[ -f '${BACKUP}' ]] && ! grep -qF '${BACKUP}' '${BACKUP}'; then
    bash '${BACKUP}' "\$@"
fi
if [[ -x '${SERVER_DIR}/deploy.sh' ]]; then
    '${SERVER_DIR}/deploy.sh'
fi
EOF
    chmod 755 "${HOOK}"
fi

if command -v crontab >/dev/null 2>&1; then
    cron_backup="/root/quasar-crontab.pre-deploy-$(date +%Y%m%d%H%M%S)"
    crontab -l 2>/dev/null > "${cron_backup}" || true
    cron_file="$(mktemp)"
    crontab -l 2>/dev/null | grep -vF "cd ${APP_DIR} && git fetch origin main" > "${cron_file}" || true
    printf '%s\n' "* * * * * cd ${APP_DIR} && git fetch origin main --quiet && git reset --hard origin/main --quiet && ${SERVER_DIR}/deploy.sh && chown -R www-data:www-data ${APP_DIR}" >> "${cron_file}"
    crontab "${cron_file}"
    rm -f "${cron_file}"
fi

systemctl restart "${SERVICE_NAME}"
echo "Quasar API installed and quasar-api.service is running."
