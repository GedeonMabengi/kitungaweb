
#!/bin/sh
set -e

cd /var/www/html

echo "Préparation de Laravel..."

mkdir -p storage/framework/cache
mkdir -p storage/framework/sessions
mkdir -p storage/framework/views
mkdir -p storage/logs
mkdir -p bootstrap/cache

php artisan storage:link --force

# Exécuter les migrations uniquement si demandé
if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
    echo "Exécution des migrations..."
    php artisan migrate --force
fi

# Optimisation Laravel
php artisan config:clear
php artisan config:cache
php artisan view:cache

echo "Démarrage du serveur Apache..."

exec "$@"
