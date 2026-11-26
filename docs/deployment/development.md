# Development setup

For Phase 7's separate mock authority and durable synchronization worker, follow [central sync setup](phase-7.md). No real cloud URL or credential is configured.

For the opt-in Phase 6 mock gateway, follow [gateway setup and recovery](phase-6.md) after the foundation setup below. Real serial access remains locked.

## Prerequisites

- Node 24 LTS recommended (tested 24.15.0), npm (tested 11.12.1). Project engine range also permits Node 22.12+ within 22 and Node 26+.
- PHP 8.3+ and Composer 2. Current lockfile resolves against PHP 8.3.0; executed with PHP 8.5.12 and Composer 2.9.7. Run `composer check-platform-reqs` on the actual runtime. Enable PDO SQLite / sqlite3 plus Laravel's required PHP extensions (ctype, curl, DOM, fileinfo, filter, hash, mbstring, OpenSSL, PCRE, PDO, session, tokenizer, XML). ZIP assists Composer extraction; intl is enabled locally.
- Python 3.11+ (tested 3.14.4), with venv and pip. The Windows Store `python` alias on the original machine did not work; use a real interpreter path.
- Installed Google Chrome for the optional Playwright smoke tests.

XAMPP's installed PHP 8.2.12 cannot run Laravel 13. The prepared workspace has a separate verified official PHP 8.5.12 NTS x64 build in ignored `.tools/php`; XAMPP was not changed. It uses `.tools/php/php.ini`, enabling the extensions above and this machine's `C:/xampp/php/extras/ssl/cacert.pem`. This runtime is not part of source control. On another machine install compatible PHP from the official PHP distribution and configure a valid CA bundle; do not bypass TLS verification. The downloaded archive SHA-256 was `2a36a2edcb7a5b9252f638fd5e4cf84d7f6e066092654220dc0b63e5cf4e9723`.

## First-time installation

Run from the repository root. These steps are for a fresh checkout; preserve existing `.env` files and application keys.

```powershell
npm.cmd ci
if (!(Test-Path apps/kiosk/.env)) { Copy-Item apps/kiosk/.env.example apps/kiosk/.env }

# Optional on this prepared machine: use project PHP in this terminal only.
$env:PATH = "$PWD\.tools\php;$env:PATH"
php --version

Set-Location apps/local-api
composer install
if (!(Test-Path .env)) {
    Copy-Item .env.example .env
    php artisan key:generate
}
if (!(Test-Path database/database.sqlite)) {
    New-Item -ItemType File database/database.sqlite | Out-Null
}
php artisan config:clear
composer check-platform-reqs
Set-Location ../..

# Use a full interpreter path with PowerShell's & operator if python is an alias.
python -m venv apps/hardware-gateway/.venv
apps/hardware-gateway/.venv/Scripts/python.exe -m pip install -r apps/hardware-gateway/requirements-dev.lock
apps/hardware-gateway/.venv/Scripts/python.exe -m pip install -e apps/hardware-gateway
```

No migrations are needed for the Phase 1 read-only connectivity probe. Future schemas must be introduced by explicit reviewed migrations. Do not run destructive migration resets against future data. On POSIX systems use `npm`, a configured `php`, `python3`, and `.venv/bin/python` in place of Windows paths.

## Configuration

| File | Settings |
| --- | --- |
| `apps/kiosk/.env` | `VITE_LOCAL_API_URL=http://127.0.0.1:8000` (API base, no `/api` suffix). Vite variables are public browser configuration; never put secrets here. Restart Vite after edits. |
| `apps/local-api/.env` | Generated `APP_KEY`, `DB_CONNECTION=sqlite`, exact `KIOSK_ORIGIN=http://127.0.0.1:5173`, debug disabled, daily logs with seven-day retention. SQLite defaults to `database/database.sqlite`. Use an absolute `DB_DATABASE` path if overriding. |
| Gateway process environment | `SMARTCYCLE_GATEWAY_TRANSPORT=mock`, log level, and housekeeping poll interval (0.1–60 seconds). `.env.example` documents the values; the gateway does not auto-load `.env`. |

Example gateway override: `$env:SMARTCYCLE_GATEWAY_LOG_LEVEL = 'DEBUG'`. All non-mock transport values are rejected. The housekeeping interval has no relationship to physical timing.

## Run and stop

Use the three terminal commands in the root README. Stop each process with Ctrl+C. The gateway accepts `--once` for a finite startup check. Vite strictly uses port 5173 so CORS cannot silently drift to another port. Use exactly `127.0.0.1`; `localhost` is a different browser origin. If ports are occupied, stop the old development process or intentionally update both origin/base URL settings.

The repository-level `.htaccess` denies Apache access to this source tree because it resides in `htdocs`. Development does not use Apache. A future deployment must serve only built kiosk assets and Laravel's `public` directory, bind services appropriately, and keep source, databases, logs, and environment files private. Production service supervision, TLS, kiosk lockdown, backups, and automatic startup are not implemented here.

## Checks

From the root:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
apps/hardware-gateway/.venv/Scripts/python.exe -m pytest apps/hardware-gateway/tests
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway --once
```

From `apps/local-api`, with compatible PHP on PATH:

```powershell
composer validate --strict
composer check-platform-reqs
php artisan test
php vendor/bin/pint --test
php artisan route:list
```

For this machine, replace `php` with `../../.tools/php/php.exe`; Composer may likewise be run as `../../.tools/php/php.exe C:/composer/composer.phar`.

With the frontend and API running, from the root:

```powershell
npm.cmd run test:browser
```

Playwright uses installed Chrome and tests 1920×1080, 1366×768, and 1280×800. It verifies real cross-origin API connectivity, retry, viewport fit, button height, and simulated network failure. It does not start services automatically or exercise real touchscreen hardware.

## Manual verification

1. Open `http://127.0.0.1:8000/api/health`; expect the documented HTTP 200 JSON.
2. Open `http://127.0.0.1:5173` for the bilingual idle screen. Open **Screen previews** for API/SQLite diagnostics and **Check connection**.
3. In the preview dialog, stop the API and press the connection status/retry control. It should report unavailable within five seconds. Restart the API and retry to recover. Machine availability remains demonstration-only.
4. Run the gateway with `--once`; expect mock-only startup and shutdown messages and exit code 0. Run without the flag and use Ctrl+C to verify continuous startup/shutdown.
5. Inspect the screen at the three specified landscape viewport sizes. These are test dimensions, not a claim about the actual touchscreen resolution.

Laravel logs reside in `apps/local-api/storage/logs`; gateway logs go to stderr. A health failure does not reveal exception details. CORS is not an authentication boundary, and no physical-control endpoints exist.

## Phase 5 additions

Complete [Phase 5 setup](phase-5.md) for migrations, device authorization, server-only proxy credentials, demo rates, mock outbox processing and isolated browser tests. Earlier frontend-only phase instructions are historical.

