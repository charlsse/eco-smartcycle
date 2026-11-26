# Separate resident and kiosk deployments

For temporary smartphone testing, use the [restricted Cloudflare workflow](cloudflare-testing.md). Ngrok remains available as fallback; only one public tunnel may run at a time.

For supervised phone QR testing through the assigned ngrok HTTPS domain, use [the resident-only tunnel workflow](ngrok-testing.md). Do not tunnel either Vite frontend or the kiosk Local API directly.

Resident authentication now uses mobile numbers and OTPs. See [mobile authentication, migration and mock-code retrieval](mobile-authentication.md). Existing installations must run the additive mobile migration before using the updated account forms.

## Frontends

From the repository root:

```powershell
npm.cmd ci
npm.cmd run dev:resident   # Resident Portal: http://127.0.0.1:5174
npm.cmd run dev            # Existing kiosk: http://127.0.0.1:5173 (separate terminal)
npm.cmd run build:all      # Independent dist folders; never combine them
```

The resident Vite proxy permits only `/resident-api` to `127.0.0.1:8002`. It never forwards `/api/v1` or `/local-api`. The landing page works without account services; account pages show a service error rather than invented data.

## Development account service

For an already initialized workspace, run `node scripts/dev-local.mjs` from the repository root. It reuses healthy services, starts missing resident/kiosk frontends and APIs on loopback, and rejects occupied unhealthy ports. Keep its terminal open; Ctrl+C stops only process trees it started. It does not initialize databases, replace keys, or change Windows startup/firewall settings.

PHP 8.3+ with PDO SQLite and the existing `apps/local-api/vendor` dependencies is required. This reuses the existing Laravel installation instead of maintaining a second dependency tree. Use `.tools/php/php.exe` in this workspace, or set your approved PHP path. Start from `apps/central-api`:

1. Copy `.env.example` to `.env`. Set `RESIDENT_DATABASE` to a new absolute private path outside every served directory and `RESIDENT_ORIGIN=http://127.0.0.1:5174`.
2. Create `storage/bootstrap`, `storage/framework/cache/data`, `storage/framework/sessions`, `storage/framework/views` and `storage/logs`. Grant only the service account write access.
3. Run `php artisan key:generate` only if APP_KEY is empty. Run `php artisan resident:install` only for a new database; it refuses to overwrite an existing file. No accounts or rewards are seeded.
4. Run `php artisan serve --host=127.0.0.1 --port=8002` for development only. Register through the portal with a fictional development identity and retrieve mock OTPs through the restricted CLI described above.
5. A trusted operator may run `php artisan resident:approve-development <E.164-mobile-or-legacy-email>` to enable linking in development. Never interpret this as verified residency.

For a complete isolated run without modifying your normal databases/configuration:

```powershell
npm.cmd run test:resident:integration
```

This provisions isolated databases and credentials under ignored `.tools`, starts private test servers, registers a fictional browser-test account, runs QR/deposit/sync/layout checks, and stops its servers. It leaves the artifacts for inspection. Do not serve `.tools`.

## Opt-in kiosk linking on one development workstation

Use the device ID printed by `smartcycle:provision`. From the central CLI run `resident:register-device <device-id> --token-file=<new-private-path>`. In the local API environment set:

```dotenv
APP_ENV=local
KIOSK_SIMULATION_ENABLED=true
CENTRAL_SYNC_ENABLED=true
CENTRAL_DRIVER=resident-mock
CENTRAL_DEVICE_ID=<same-local-device-id>
CENTRAL_DEVICE_TOKEN_FILE=<private-central-token-file>
RESIDENT_DEVELOPMENT_ENABLED=true
RESIDENT_DATABASE=<same-private-resident-development-database>
RESIDENT_ORIGIN=http://127.0.0.1:5174
RESIDENT_MOCK_CONFIRMATION=pending
```

Keep the existing separate local proxy credential configuration. Set `VITE_RESIDENT_LINKING=true` and `VITE_QR_SCANNER=disabled` in the kiosk environment and restart Vite. Both PHP processes must use the same development authority path. The QR must be opened in a browser on the same workstation for this loopback profile; it is not a phone-accessible deployment. Do not expose the kiosk to solve phone access.

Only for explicit mock confirmation checks, set `RESIDENT_MOCK_POINTS_PER_BOTTLE` to a test integer and `RESIDENT_MOCK_CONFIRMATION=confirm` for the trusted `php artisan smartcycle:sync <device-name-or-id>` process. Default pending/unconfigured records do not award points. The portal labels the development ledger and disables redemptions. The legacy Phase 7 `CENTRAL_DRIVER=mock` path remains unchanged.

## Hosting and Windows startup

- Public HTTPS host: use `deployment/nginx/resident.conf.example`, root **only** `apps/resident-portal/dist`. The illustrative domain/certificates must be replaced. The current template intentionally returns 503 for account services because production identity/rewards approval is outstanding. No site was published by this change.
- Physical machine: retain `deployment/nginx/kiosk.conf.example` and private FastCGI/device credential includes, bound to **127.0.0.1:8080**. Windows IIS uses an equivalent loopback-only binding and the existing Phase 8 runbook. The kiosk, local API and gateway must have no public or LAN listener.
- The repository-root `.htaccess` denies direct XAMPP source access. Do not weaken this to host the site; create a dedicated virtual host pointing at the resident build instead. Ensure inherited Apache directory policy allows only the selected build directory.
- `deployment/windows/Launch-Kiosk.ps1 -Port 8080` waits for the local host then opens Edge fullscreen. Configure a Task Scheduler task at the kiosk account's logon using the absolute script path, a single-instance policy and the approved PowerShell execution policy. Do not use elevation, `--disable-web-security`, browser timeout resets, or a task that clears unresolved operations. Start the production hosting service separately before logon. No task/service/firewall change is installed automatically.
- Production session settings require a private unique APP_KEY, `APP_ENV=production`, debug off, Secure/HttpOnly/Strict cookies, host-only cookie scope, exact HTTPS Origin, private session/cache directories and reviewed HTTPS ingestion. Setting production does **not** enable the development authority.

Keep existing maintenance admission blocking, safe recovery, backup and startup checks from [Phase 8](phase-8.md). Validate server configuration, OS bindings, firewall, reboot, power loss and touch behavior on the actual machine. Deployment templates and the Windows launcher have not been installed or exercised on a physical kiosk.
