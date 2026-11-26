# Phase 5 development setup

First install the foundation dependencies using [development.md](development.md). Use PHP 8.3+ with PDO SQLite; this Windows workspace has verified PHP 8.5.12 at `.tools/php/php.exe`. XAMPP's PHP 8.2 is too old. All commands below assume PowerShell and the repository root unless noted.

## One-time preparation

Preserve existing `.env` files. Copy each `.env.example` only when its corresponding `.env` is missing. In `apps/local-api/.env`, set `APP_ENV=local`, `DB_CONNECTION=sqlite`, `KIOSK_SIMULATION_ENABLED=true`. For an explicitly artificial demo, optionally set `DEMO_POINTS_PER_BOTTLE=1`; there is deliberately no default/approved rate. Keep `MOCK_CENTRAL_MODE=pending`.

```powershell
Set-Location apps/local-api
../../.tools/php/php.exe artisan migrate
../../.tools/php/php.exe artisan smartcycle:provision kiosk-development --token-file=../../.tools/local-api-device-token
```

Provision once. It refuses to overwrite an existing token file. This prepared workspace already has a provisioned development device; reuse it. The database stores only a token hash. Keep the token file under ignored `.tools` with OS access limited to the kiosk operator. To revoke, disable the corresponding device record through a trusted administrative database session; do not delete its historical sessions or transactions.

In `apps/kiosk/.env.local`, set the **server-only** path:

```dotenv
LOCAL_API_DEVICE_TOKEN_FILE=../../.tools/local-api-device-token
```

Never put device credentials in a `VITE_` variable. Restart Vite after changing its server configuration. Defaults proxy to `http://127.0.0.1:8000`; `LOCAL_API_PROXY_TARGET` can select another IPv4 loopback port for isolated development. Do not expose Vite or the PHP server externally.

## Run and exercise

Start the API from `apps/local-api` with `../../.tools/php/php.exe artisan serve --host=127.0.0.1 --port=8000`. In another terminal at the root, run `npm.cmd run dev`. Open `http://127.0.0.1:5173`, identify `DEMO-001`, then Continue. The Python mock gateway is not connected to this workflow and does not need to run for Phase 5.

Use Detect bottle, Send measurement, Eligible bottle, Acknowledge gate command, Confirm gate open, then Confirm physical deposit. Only the last committed event creates a transaction/outbox item. The UI displays proposed points and pending central confirmation separately. End practice session requests safe closure; Request safe recovery and Confirm safe reset finish an occupied session. A rejected bottle stays at the same opening and requires Confirm bottle removal before normal recovery.

## Explicit mock authority exercise

From `apps/local-api`, the default command only records an attempt and leaves proposals pending:

```powershell
../../.tools/php/php.exe artisan smartcycle:mock-outbox
```

To simulate authoritative confirmation (no cloud call, no real rewards):

```powershell
$env:MOCK_CENTRAL_MODE='confirm'
../../.tools/php/php.exe artisan smartcycle:mock-outbox
Remove-Item Env:MOCK_CENTRAL_MODE
```

Use `reject` to demonstrate declined proposals. Mode changes do not alter already processed receipts. The UI polls committed mock receipts during the session. The fixed welcome balance is a separate mock snapshot and never becomes a local account ledger. A transaction created with no configured rate remains awaiting_rate; no automatic retrospective repricing is implemented.

## Verification

From the root:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run test:browser:isolated
npm.cmd run test:production
```

The isolated browser runner starts its own PHP server on 8001 and Vite on 5175, provisions a separate device and fresh SQLite database, and runs Chrome at all three target sizes. Ports must be free. Chrome and Playwright dependencies must be installed. Set `SMARTCYCLE_PHP` to another compatible PHP executable if the portable one is unavailable. Tests use the actual HTTP API and SQLite, including an intentionally lost post-commit response. The runner retains databases/credentials privately under ignored `.tools/browser-*` for debugging and terminates its server processes. Its fixture only resolves simulated operations in that disposable database and never deletes audit records. Direct `playwright test` is not suitable for mutation tests against the development kiosk; use the isolated command.

Production smoke testing uses the existing [production test configuration](../../playwright.production.config.ts), which starts a preview of the built bundle. Simulation controls remain unavailable there.

From `apps/local-api`:

```powershell
../../.tools/php/php.exe artisan migrate:status
../../.tools/php/php.exe artisan test
../../.tools/php/php.exe vendor/bin/pint --test
```

PHPUnit uses an isolated in-memory database plus a temporary file-backed restart test. Never run `migrate:fresh`, truncate tables, or delete the working SQLite file to recover a kiosk. Resume its session and perform explicit safe mock recovery instead. Before real hardware or real residents, recovery/retention/security requirements need a separate implementation phase.
