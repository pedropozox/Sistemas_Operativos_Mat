#!/bin/bash
# Prerrequisitos: python3-venv nginx sqlite3 ufw cron curl.
# Uso en nuestra VM: sudo bash deploy/instalar.sh
set -euo pipefail
test "$(id -u)" -eq 0 || { echo 'Ejecuta con sudo.'; exit 1; }
SOURCE=$(cd -- "$(dirname -- "$0")/.." && pwd)
SITE=${NGINX_SITE:-/etc/nginx/sites-available/biblioteca}
test -f "$SITE" || { echo 'Indica con NGINX_SITE el archivo del sitio nginx activo.'; exit 1; }
for tool in python3 nginx sqlite3 ufw curl; do command -v "$tool" >/dev/null; done
if ! id conecta4 >/dev/null 2>&1; then
    useradd --system --home-dir /opt/conecta4 --shell /usr/sbin/nologin conecta4
fi
install -d -o root -g conecta4 -m 750 /opt/conecta4
install -d -o conecta4 -g conecta4 -m 700 /var/lib/conecta4 /var/backups/conecta4
if [ "$SOURCE" != /opt/conecta4 ]; then
    cp "$SOURCE/app.py" "$SOURCE/index.html" "$SOURCE/requirements.txt" /opt/conecta4/
    cp -r "$SOURCE/static" "$SOURCE/deploy" "$SOURCE/tests" /opt/conecta4/
fi
python3 -m venv /opt/conecta4/venv
/opt/conecta4/venv/bin/pip install --timeout 20 --retries 1 -r /opt/conecta4/requirements.txt
chown -R root:conecta4 /opt/conecta4
chmod -R u=rwX,g=rX,o= /opt/conecta4
install -m 644 "$SOURCE/deploy/conecta4.service" /etc/systemd/system/conecta4.service
install -m 644 "$SOURCE/deploy/nginx-location.conf" /etc/nginx/snippets/conecta4.conf
SITE_BACKUP="$SITE.antes-conecta4.$(date +%Y%m%d%H%M%S)"
cp -a "$SITE" "$SITE_BACKUP"
python3 "$SOURCE/deploy/configurar_nginx.py" "$SITE"
if ! nginx -t; then cp -a "$SITE_BACKUP" "$SITE"; echo 'Se restauró el sitio anterior.'; exit 1; fi
systemctl daemon-reload
systemctl enable --now conecta4
systemctl restart conecta4
systemctl enable --now nginx cron
systemctl reload nginx
ufw allow 22/tcp
ufw allow 80/tcp
ufw --force enable
install -m 755 "$SOURCE/deploy/conecta4-backup" /usr/local/bin/conecta4-backup
install -m 644 "$SOURCE/deploy/conecta4-backup.cron" /etc/cron.d/conecta4-backup
for attempt in $(seq 1 20); do
    if curl --fail --silent http://127.0.0.1/juego/api/health; then break; fi
    sleep 1
done
curl --fail --silent http://127.0.0.1/juego/api/health
runuser -u conecta4 -- /usr/local/bin/conecta4-backup
systemctl --no-pager --full status conecta4
echo 'La biblioteca conserva su sitio. El juego está en http://IP-DE-UBUNTU/juego/'
