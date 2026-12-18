#!/bin/sh
set -e

cd /var/www/html

mkdir -p storage/framework/cache \
         storage/framework/sessions \
         storage/framework/views \
         storage/logs \
         bootstrap/cache

chown -R www-data:www-data storage bootstrap/cache
chmod -R ug+rwx storage bootstrap/cache

if [ "${KITUNGA_DUO:-true}" = "true" ]; then
    php artisan config:clear
    php docker/duo.php
    unset DUO_ADMIN_PASSWORD DUO_VENDEUR_PASSWORD
elif [ "${KITUNGA_DUO}" != "false" ]; then
    echo "KITUNGA_DUO must be true or false" >&2
    exit 1
elif [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
    php artisan migrate --force
fi

php artisan config:cache
php artisan route:cache
php artisan view:cache

exec apache2-foreground
