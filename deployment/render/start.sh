#!/bin/sh
set -eu
umask 077
cd /app
export PORT="${PORT:-10000}"
if [ "$PORT" != "10000" ]; then
  echo 'Set Render PORT to 10000 for this container.' >&2
  exit 1
fi
export APP_URL="${APP_URL:-${RENDER_EXTERNAL_URL:-}}"
export RESIDENT_ORIGIN="${RESIDENT_ORIGIN:-$APP_URL}"
case "$RESIDENT_ORIGIN" in https://*) ;; *) echo 'A public HTTPS origin is required.' >&2; exit 1 ;; esac
mkdir -p /var/data/storage/framework/cache/data /var/data/storage/framework/sessions /var/data/storage/framework/views /var/data/storage/logs /var/data/storage/bootstrap
if [ ! -f /var/data/app-key ]; then
  php -r 'file_put_contents("/var/data/app-key", "base64:".base64_encode(random_bytes(32)));'
fi
export APP_KEY="$(cat /var/data/app-key)"
php /app/initialize.php
# Persist sessions, caches and logs alongside the SQLite database.
if [ ! -L /app/apps/central-api/storage ]; then
  mv /app/apps/central-api/storage /app/apps/central-api/storage-image
  ln -s /var/data/storage /app/apps/central-api/storage
fi
chown -R www-data:www-data /var/data
chmod 700 /var/data
printf 'Listen 10000\n' > /etc/apache2/ports.conf
exec apache2-foreground
