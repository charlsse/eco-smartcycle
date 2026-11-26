# Phase 8: local deployment and operator runbook

This prepares a production-capable **hosting layout** for the prototype. It does not install OS services, drivers, firewall rules, accounts or kiosk policies. Those changes require the machine owner's approval and target-machine validation. The supplied Nginx/systemd files are reviewable examples, not evidence of deployment on Linux or IIS.

## Operating profiles

| Profile | Purpose and limits |
| --- | --- |
| Isolated development demonstration | Existing test runners start disposable development services and expose clearly labelled mock scanner/hardware controls. Use this for the 20-case acceptance checklist. These servers are not the final deployment server. |
| Production build on local application server | Nginx + PHP-FPM on Linux, or IIS + PHP FastCGI on Windows; static React build, protected API proxy, localhost bindings. Simulated scanner/hardware controls remain disabled. No real scanner, cloud or serial transport exists, so this profile does not accept bottles. |
| Maintenance | Standalone bilingual `/maintenance.html`, paired with Laravel maintenance mode and stopped admissions. The page makes no reset/actuation/API calls. Unresolved operations must still be retained and reconciled. |

Do not change `import.meta.env.DEV` checks or pretend a production build has a verified scanner to make a demonstration appear operational. The full real-machine launch remains gated on physical integration. Summary in the React screen preview is still a placeholder; actual session transactions are shown in the recycling workflow, not a completed resident receipt screen.

## Runtime and storage prerequisites

- PHP 8.3 or newer for Laravel 13; run `composer check-platform-reqs` on the target rather than relying on the bundled development PHP. The test environment uses `.tools/php/php.exe`; the older XAMPP PHP must not be substituted blindly. Enable PDO SQLite/sqlite3 and Laravel extensions: Ctype, cURL, DOM, Fileinfo, Filter, Hash, Mbstring, OpenSSL, PCRE, PDO, Session, Tokenizer and XML. Enable OPcache in the serving SAPI. Match x64 runtime libraries and FastCGI/FPM architecture.
- Composer 2 for locked backend installation. Node matching root `package.json` engines and npm for `npm ci` / build; Node/Vite need not serve the final frontend. Python 3.11+ with a dedicated venv and the gateway package installed. PySerial and USB drivers are not required for the locked mock transport.
- A modern supported Chromium browser, actual touchscreen driver, calibrated touch coordinates, and tested OS scaling. The tested sizes are CSS viewports, not claims about the panel's native resolution. Verify 100% zoom, taskbar/fullscreen behavior and both languages on the actual 15.6-inch display.
- Local persistent storage, outside the web roots and release directories: kiosk SQLite, separate mock-authority SQLite, gateway SQLite, private credential files, Laravel storage/logs, and backups. Use absolute paths. The service account needs write permission on SQLite **parent directories** for journals/WAL/SHM, not just database files. Do not put live SQLite databases on a network share or sync folder.
- Serve only React `dist` and Laravel's `public/index.php`. Never expose the repository, `.env`, credentials, `.tools`, database files, vendor source, logs or backups. Use a dedicated unprivileged service identity; grant only necessary read access to code and write access to state/log directories.

Laravel's [deployment guide](https://laravel.com/framework/docs/13.x/deployment) documents the PHP requirements, public-directory boundary, production debug settings and caching. Its suggested Nginx layout is adapted here to preserve the server-only device proxy.

## Linux: Nginx and PHP-FPM

1. Have an administrator select/install supported Nginx, PHP-FPM, required extensions, Python and browser packages. Create the service account and approved directory permissions. No package manager or privileged command was run by this task.
2. Place a release under `/opt/smartcycle/releases/<release-id>` with a `current` pointer after review. Keep state under `/var/lib/smartcycle` and private configuration under `/etc/smartcycle`. Paths are examples, not assumed existing locations.
3. Run `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` from the release root. Production health requests always use the page origin; `VITE_LOCAL_API_URL` applies only during development. Never add a `VITE_*` secret. The protected client already uses `/local-api` on the same origin.
4. In `apps/local-api`, run `composer install --no-dev --prefer-dist --optimize-autoloader` and `composer check-platform-reqs`. Keep the existing APP_KEY when upgrading; generate one only for a new empty installation. Prepare the private environment, then back up and run `php artisan migrate --force`. Never run `migrate:fresh` against machine data.
5. Configure a dedicated PHP-FPM pool with its Unix socket at the reviewed path (the example uses `/run/php/smartcycle.sock`). Limit socket access to the web-server account. PHP must have the same environment/path permissions as the CLI worker. Do not expose an FPM TCP listener to the LAN. Use an appropriately small worker pool for the compact PC; load-test before increasing it.
6. Review [kiosk.conf.example](../../deployment/nginx/kiosk.conf.example) and [fastcgi-kiosk.conf.example](../../deployment/nginx/fastcgi-kiosk.conf.example). Install them only after approval. The listener is `127.0.0.1:8080`, the frontend root is `apps/kiosk/dist`, and FastCGI executes only Laravel's public front controller. `/local-api/*` maps to `/api/v1/*`; `/api/health` is the only public diagnostic API route. Arbitrary `/api/*`, PHP files and hidden files are denied.
7. Provision a local device through the existing `smartcycle:provision` command, retaining its private credential file. In the administrator-owned `/etc/smartcycle/device-authorization.conf`, set `fastcgi_param HTTP_AUTHORIZATION "Bearer <actual private device token>";`. Do not put this real file in the repository. The example disables forwarding client headers and supplies its own credential, forwards only required request metadata/idempotency key, checks Host and Origin/Fetch Metadata, and disables upstream retries. Local processes are part of the trusted OS boundary; localhost is not isolation from a malicious logged-in user.
8. Run `nginx -t` and the installed PHP-FPM configuration check on the target before reload. These checks could not be run here because the target Nginx/FPM environment is not installed. Validate `/api/health`, authorized same-origin `/local-api/readiness`, foreign-origin rejection, no secret-file access and loopback-only listeners before browser launch.
9. Configure `APP_ENV=production`, `APP_DEBUG=false`, `APP_URL=http://127.0.0.1:8080`, `KIOSK_ORIGIN=http://127.0.0.1:8080`, `DB_CONNECTION=sqlite` and absolute `DB_DATABASE`. Keep `KIOSK_SIMULATION_ENABLED=false`, `GATEWAY_ENABLED=false` and `CENTRAL_SYNC_ENABLED=false` in this locked production profile. After environment review use `php artisan config:cache`; restart long-running processes after changes. Do not assume CLI environment overrides replace a cached Laravel configuration.

The [Nginx FastCGI reference](https://nginx.org/en/docs/http/ngx_http_fastcgi_module.html) documents the request parameter and upstream controls used by the example. Header/security behavior still needs integration testing with the installed Nginx/PHP versions; a passing Vite proxy test is not a deployment-server test.

## Windows: IIS and PHP FastCGI

Use IIS with the CGI/FastCGI feature, supported non-thread-safe PHP, the PHP extensions above, and reviewed URL Rewrite/ARR support. Feature installation and application-pool identities require administrator review; no permissions or drivers are assumed. Follow [PHP's IIS installation guide](https://www.php.net/manual/en/install.windows.iis.php) and [Microsoft FastCGI configuration](https://learn.microsoft.com/en-us/iis/configuration/system.webserver/fastcgi/). The handler uses `php-cgi.exe`, not `php.exe`.

Use a frontend site bound only to `127.0.0.1:8080`, rooted at the built `apps/kiosk/dist`, and an API site bound only to `127.0.0.1:8081`, rooted at `apps/local-api/public`. Use a dedicated application pool identity with read-only code and explicit state/storage/cache permissions. Disable directory listing and detailed public error pages. Configure Laravel's front-controller rewrite on the API site; do not point it at the repository root.

On the frontend site, have the administrator configure URL Rewrite/ARR to route `/local-api/(...)` to `http://127.0.0.1:8081/api/v1/(...)` and `/api/health` to the backend health path. Preserve method, body and Idempotency-Key, set the device bearer credential **server-side**, overwrite any caller Authorization, enforce the exact frontend Host and same Origin/Fetch Metadata, and disable automatic POST retries. Store secret rewrite configuration outside public source with restrictive ACLs and exclude it from exports/backups intended for sharing. Deny other `/api/` and backend source paths. Serve SPA fallbacks only after proxy rules and deny hidden/database files. Use the Linux template's behavior as a review checklist, not literal IIS syntax.

Validate these rules on the actual IIS installation before deployment. This workspace does not claim an installed/tested IIS site or ARR configuration. If the proxy cannot meet the security checks, keep the application in maintenance; do not work around it by putting the device token in JavaScript or allowing anonymous local API writes.

## Startup, restart and browser kiosk mode

Start services in this order: persistent storage available → database integrity/migrations checked → application server → optional approved mock gateway → optional mock gateway watcher/sync worker → health check → browser. The Phase 6/7 mock bridges intentionally run only in Laravel local/testing environments. They are for supervised demonstrations and cannot be enabled merely by setting a production flag.

The [gateway systemd example](../../deployment/linux/smartcycle-gateway.service.example) demonstrates a dedicated user, private environment file, restricted writable directory, bounded restart frequency, five-second restart delay and journal logging. Its environment must explicitly set mock transport, loopback host, private token and persistent state path. Default mock injection should be false outside an operator test. Python does not load `.env` automatically. Configure equivalent watcher units only for approved mock testing with exact absolute PHP/artisan/device arguments from the Phase 6/7 runbooks. Restarts may restore service connectivity; they must not clear ERROR, reset an occupied operation or replay a motor proposal.

On Windows, an administrator can configure service management or Task Scheduler startup tasks under a dedicated account with absolute executable paths, correct working directories, private environment provisioning, single-instance policy and restart-on-failure (for example five seconds, capped retries). Do not register `php artisan serve` or Vite as the final service. Validate automatic startup and power-loss recovery with mock data first. On Linux, use reviewed systemd services plus a desktop-user autostart entry for the browser; a system service without a desktop session cannot reliably display a kiosk window.

For an approved Windows desktop session, an example manual launch is:

```text
"<verified path to msedge.exe>" --kiosk http://127.0.0.1:8080 --edge-kiosk-type=fullscreen --no-first-run
```

Microsoft documents these [Edge kiosk options](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-configure-kiosk-mode). Verify the executable path and supported OS/browser policy. Do not configure a browser idle reset that discards an unresolved physical session; the application controls safe inactivity. On Linux, a reviewed Chromium launcher can use `chromium --kiosk http://127.0.0.1:8080 --no-first-run` in the kiosk user's desktop session. Do not use `--no-sandbox` or `--disable-web-security`. Fullscreen alone is not OS lockdown: assigned access, escape controls, USB policy and operator access need separate approval/testing.

## Maintenance, logging and firewall

Before maintenance, stop admissions and finish safe mock removal/reset if possible. Never erase unresolved state just to reach idle. Enable Laravel maintenance (`php artisan down`) and serve `/maintenance.html`. The Nginx example uses a reviewed `/var/lib/smartcycle/maintenance.flag` to return the maintenance page for root navigation; combine it with Laravel maintenance so bypassing the page cannot create a session. IIS can use an equivalent administrator-controlled maintenance rewrite. Directly opening the static page alone does not inhibit the backend.

Use Laravel daily logs or stderr collection with bounded rotation, PHP-FPM/IIS error logs, web-server access logs without Authorization/body logging, and gateway/service journal retention limits. Log operation/transaction IDs and status/error codes, never tokens, QR contents or resident details. Monitor disk free space, SQLite write failures, blocked outbox records and repeated restart failures. Do not silently purge unresolved transactions to free space. Apply explicit retention rules only after the project's privacy/recovery policy is approved.

Bind the frontend/API/gateway to IPv4 loopback only; disable unintended wildcard and IPv6 listeners. Reject inbound LAN access to frontend, API, gateway and FastCGI ports. No inbound firewall exceptions are needed for a local kiosk. Have an administrator inspect listening sockets with `Get-NetTCPConnection`/`netstat` on Windows or `ss -ltnp` on Linux and test from another host. Do not change firewall policy automatically. Future real cloud traffic must use approved outbound HTTPS destinations; none is configured now.

## Safe shutdown, backup and recovery

1. Show maintenance and stop new sessions. Let confirmed mock operations reconcile or record the unresolved IDs; do not assert physical reset without evidence. Stop the browser after admissions are blocked.
2. Stop CLI watchers and gateway gracefully (SIGTERM/Ctrl+C where supported), then stop API writers. Allow bounded shutdown; if forced power loss occurs, journals must drive recovery. A future powered mechanism needs independently verified firmware safety and power-loss behavior.
3. Back up kiosk, gateway and mock-authority SQLite as one coordinated stopped-writer recovery set, along with release/contract versions and private configuration/APP_KEY stored securely. Preserve originals and record checksums. Do not copy only the main file of an active WAL database.
4. The supplied utility uses SQLite's backup API and verifies the result:

```text
python scripts/backup-sqlite.py <source.sqlite> <new-backup.sqlite>
```

It opens the source read-only and refuses an existing destination. It does not stop services or claim cross-database atomicity. Choose a backup directory with restrictive permissions; it is not inside a served directory. Its automated test verifies committed WAL data and overwrite protection.
5. Restore only with all writers stopped, into a reviewed separate recovery directory first. Run `PRAGMA integrity_check`, compare operation/outbox/receipt counts and versions, and test with the matching release. Keep the failed originals for investigation. Do not restore stale central receipts independently of kiosk/gateway state or delete WAL files to make startup succeed. Preserve gateway journal identity/cursor; mismatch must remain a reconciliation fault.
6. Restart the application server and mock services, inspect readiness and unresolved records, then use explicit recovery/receipt retries. Pending rewards must not become confirmed without authority acknowledgment. Only remove maintenance and relaunch the browser after inspection. Repeat the manual acceptance checklist.

## Updates and rollback

Build/test a separate release from locked dependencies; do not run dependency updates on the live machine. Review migrations and runtime requirements, block admissions, stop writers, create/verify the coordinated backup, then apply migrations and atomically select the new release where the OS supports it. Refresh Laravel caches and restart FPM/IIS/workers so OPcache and long-running processes cannot serve mixed code. Keep index/maintenance HTML uncached; hashed assets may be cached long term.

Verify health, origin/auth protections, maintenance, language/layout and retained unresolved transactions before reopening. Rollback requires a compatible schema or the coordinated backup, not just swapping JavaScript while the database has changed. Do not run destructive migration rollback without reviewing data loss. Record versions, checksums, operator, time and results. No update script in this phase performs privileged installation or irreversible changes.
