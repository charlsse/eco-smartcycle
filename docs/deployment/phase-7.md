# Phase 7 setup, synchronization and recovery

Phase 7 is opt-in. The existing development `.env` was not switched, and valid local records were preserved. Real hardware and real cloud integration remain disabled.

## Fast isolated verification

From the workspace root:

```powershell
npm.cmd run test:central:integration
```

The runner creates separate kiosk and mock-authority databases plus private device credentials under ignored `.tools/browser-*`, provisions an enabled mock device, starts Laravel/Vite on ports 8001/5175, and runs a real browser test. It simulates a committed central receipt with a lost response, checks pending/offline UI, retries after backoff, checks confirmation and verifies that the mock balance increments once. It stops its services. Run this sequentially with ordinary and gateway browser suites because they use the same ports. No external cloud is contacted.

## Opt in to development synchronization

From `apps/local-api`, use the prepared PHP runtime (or your compatible PHP executable):

```powershell
../../.tools/php/php.exe artisan migrate
../../.tools/php/php.exe artisan smartcycle:central-register kiosk-development --token-file=C:/xampp/htdocs/SmartCycle/.tools/central-device-token
```

Use your actual enabled device name or UUID and a new private credential path. Registration prints the device UUID, not the credential. Existing credential files are never overwritten. The default mock-authority database is `apps/local-api/database/mock-central.sqlite`; if you choose another path, configure it consistently before registration and worker startup. It must be separate from kiosk SQLite. Protect the credential file with OS permissions for trusted operators only.

Set these in `apps/local-api/.env` using the printed UUID and your actual paths:

```dotenv
CENTRAL_SYNC_ENABLED=true
CENTRAL_DRIVER=mock
CENTRAL_DEVICE_ID=<printed-device-uuid>
CENTRAL_DEVICE_TOKEN_FILE=C:/xampp/htdocs/SmartCycle/.tools/central-device-token
MOCK_AUTHORITY_DATABASE=C:/xampp/htdocs/SmartCycle/apps/local-api/database/mock-central.sqlite
MOCK_AUTHORITY_MODE=confirm
MOCK_AUTHORITY_POINTS_PER_BOTTLE=7
```

**7 is an optional demonstration value only, not an approved conversion rate.** The authority's rate is independent of `DEMO_POINTS_PER_BOTTLE`, which is only the local proposal display. The authority can confirm a new Phase 7 submission even if the local demo rate is unset. Existing pre-Phase-7 `waiting_configuration` records remain retained; investigate and explicitly migrate/requeue them rather than delete them or invent a rate.

Keep `APP_ENV=local` and `KIOSK_SIMULATION_ENABLED=true` for development. Restart the API after environment changes and clear an existing Laravel configuration cache if you created one. No new `VITE_*` credential or cloud URL is needed. Start the kiosk and local API as documented in the foundation setup, then run:

```powershell
../../.tools/php/php.exe artisan smartcycle:sync kiosk-development --watch
```

Omit `--watch` for one pass. The watcher checks every five seconds but each outbox record has its own persisted backoff/lease. Phase 6's gateway watcher can run separately; sync never invokes it or issues motor commands. In central-sync mode the old `smartcycle:mock-outbox` command is blocked to prevent competing confirmation paths.

The mock authority modes are `confirm`, `reject`, `pending`, `offline`, `error`, and `lost_ack`. Configure them only in development. `lost_ack` commits a receipt but deliberately reports communication failure, so changing to `confirm` and retrying retrieves the same receipt. `pending` creates no credit. `offline` denies new sync-mode sessions and leaves existing deposits pending. A process-level environment override affects that process only; to test offline identification, change the API environment and restart it, not just the worker.

The optional `CENTRAL_DRIVER=https-mock` requires a separately supplied verified HTTPS mock endpoint in `CENTRAL_API_URL`; none is shipped or invented. It still requires mock source labels and is blocked in production. Tests exercise this adapter using Laravel HTTP fakes, not a live cloud server.

## Operator recovery

Inspect authenticated `/api/v1/sync/status`, `/api/v1/sync/pending`, transaction status or the server-side SQLite records. Retryable failures retain `last_error`, `attempts` and `next_attempt_at`. Blocked records require investigation of authorization, conflicts, malformed receipts, rate configuration or local storage errors. Readiness going online does not resolve a transaction conflict.

After correcting the cause, requeue a specific retained transaction without changing its identity:

```powershell
../../.tools/php/php.exe artisan smartcycle:sync-resume <transaction-uuid>
../../.tools/php/php.exe artisan smartcycle:sync kiosk-development
```

Resume resets the automatic retry budget for that operator-reviewed attempt cycle; it preserves the payload and key. Never edit transaction IDs to evade conflicts. Never delete unresolved outbox or authority receipts. Never replay physical actions to recover rewards synchronization. Back up both demonstration databases when reproducing a restart scenario; they have different responsibilities.

## Checks

```powershell
# Repository root
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run test:central:integration
npm.cmd run test:browser:isolated
npm.cmd run test:gateway:integration
npm.cmd run test:production
apps/hardware-gateway/.venv/Scripts/python.exe -m pytest apps/hardware-gateway/tests -q

# apps/local-api
../../.tools/php/php.exe artisan test
../../.tools/php/php.exe vendor/bin/pint --test
../../.tools/php/php.exe artisan migrate:status
```

See the [central/portal architecture and contracts](../architecture/central-api.md) and [Phase 7 verification report](../phase-7-report.md). The complete resident portal, real central deployment, device credential rotation service and production QR verification remain future work.
