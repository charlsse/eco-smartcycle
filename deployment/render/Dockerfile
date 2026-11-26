FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY package.json package-lock.json ./
COPY apps/kiosk/package.json apps/kiosk/package.json
COPY apps/resident-portal/package.json apps/resident-portal/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN npm ci --include=dev
COPY apps/resident-portal apps/resident-portal
COPY packages/contracts packages/contracts
RUN npm run build:resident

FROM php:8.5-apache-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends \
      libonig-dev libsqlite3-dev libicu-dev libzip-dev unzip \
    && docker-php-ext-install -j$(nproc) mbstring pdo_sqlite intl zip opcache \
    && a2enmod rewrite headers \
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
WORKDIR /app
COPY apps/local-api apps/local-api
COPY apps/central-api apps/central-api
RUN composer install --working-dir=apps/local-api --no-dev --no-interaction --prefer-dist --no-scripts --optimize-autoloader \
    && mkdir -p apps/local-api/bootstrap/cache apps/central-api/storage/bootstrap \
    && chown -R www-data:www-data apps/local-api/bootstrap/cache apps/central-api/storage
COPY --from=frontend /build/apps/resident-portal/dist /app/public
COPY deployment/render/apache.conf /etc/apache2/sites-available/000-default.conf
COPY deployment/render/initialize.php /app/initialize.php
COPY deployment/render/start.sh /usr/local/bin/smartcycle-start
RUN sed -i 's/\r$//' /usr/local/bin/smartcycle-start && chmod +x /usr/local/bin/smartcycle-start
EXPOSE 10000
CMD ["smartcycle-start"]
