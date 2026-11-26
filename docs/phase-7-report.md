# Phase 7 implementation and verification

Implemented Phase 7 only. Central communication remains explicitly simulated; no real cloud URL, production credential, resident portal screen or hardware action was added. Existing valid project files and local data were preserved. Central synchronization is opt-in, and the existing development `.env` was not switched.

## Features delivered

- Server-only typed `CentralClient` and validated `CentralReceipt`, with versioned shared TypeScript/JSON Schema contracts for central accounts, QR verification, confirmed points, recycling, rewards, history and device registration.
- Separate persistent mock authority with hashed device credentials, device binding, independent demonstration points computation, immutable transaction receipts and operation/event uniqueness. It does not create an authoritative resident ledger inside kiosk SQLite.
- Leased outbox worker with frozen payloads, durable next-attempt times, bounded backoff, retry budget, explicit operator resume and atomic receipt reconciliation. Repeated/lost acknowledgments reuse the same transaction identity and cannot duplicate credits.
- Offline identity rejection in sync mode, preserved confirmed physical deposits, separate pending/confirmed points, per-transaction retry/conflict errors and authenticated connectivity status. Real sessions remain prohibited.
- English/Filipino status and recovery copy, central confirmation updates through existing authenticated polling, and a polling/touch race fix that keeps reads and writes serialized without interrupting taps on development controls.
- Shared portal architecture and device-authentication design. Portal account, personal QR, balance, history and reward screens remain unimplemented.

## Important files

| Area | Files |
| --- | --- |
| Authority/client | `apps/local-api/app/Services/CentralClient.php`, `CentralReceipt.php`, `CentralFailure.php`, `MockCentralAuthority.php` |
| Durable sync | `CentralSyncWorker.php`, `config/central.php`, migration `2026_10_30_000004_add_sync_recovery.php`, CLI commands in `routes/console.php` |
| Local integration | `KioskController.php`, `KioskOperations.php`, `DemoPoints.php`, legacy `MockOutboxProcessor.php` guard, authenticated `/sync/status` route |
| Contracts | `packages/contracts/src/central.ts`, `src/local.ts`, `schemas/v1/central-proposal.schema.json` |
| UI | `TransactionSummary.tsx`, `BottleWorkflow.tsx`, `DurableHardwareAdapter.ts`, associated tests |
| Tests/runners | `CentralSyncTest.php`, `tests/central-browser/sync.spec.ts`, `playwright.central.config.ts`, `scripts/test-browser.mjs` |
| Documentation | [central/portal contracts](architecture/central-api.md), [setup and recovery](deployment/phase-7.md), root README and architecture |

## Actual verification

| Command/check | Result |
| --- | --- |
| `php artisan migrate --force` and `migrate:status` | Phase 7 migration applied as batch 4; all four migrations applied |
| `php artisan test --compact` | 38 passed, 338 assertions |
| `php vendor/bin/pint --test` | Passed |
| `npm.cmd run typecheck` | Passed |
| `npm.cmd run lint` | Passed |
| `npm.cmd test` | 63 passed across 8 files |
| `npm.cmd run build` | Passed |
| `npm.cmd run test:central:integration` | 1 passed; lost ACK, retry, UI confirmation, single credit, reload balance and bilingual layout checks |
| `npm.cmd run test:gateway:integration` | 1 passed; Python → Laravel → React safety and recovery regression |
| `npm.cmd run test:browser:isolated` | 45 passed across 1920×1080, 1366×768 and 1280×800 |
| `npm.cmd run test:production` | 1 passed; development identification remains disabled |
| Python `pytest` | 29 passed; gateway regression suite |
| Production asset credential scan | Zero isolated central test credentials found in built assets |

Backend integration tests cover central-side idempotency, duplicate physical evidence, lost acknowledgments, reconstructed clients/workers, live/expired leases, retry exhaustion, separate authority computation, denied offline identification, authorization, conflicting payloads, malformed receipts, invalid physical claims and local commit rollback after central acceptance. HTTP client tests use Laravel fakes with stray requests prevented and verify HTTPS/authentication headers; no external cloud was contacted.

Two failures found during verification were fixed: integral weight values serialized as `20.0` versus `20` initially caused a retry fingerprint conflict, so authority fingerprints now canonicalize numeric grams; and a background poll could interrupt a development-control tap, so reads no longer toggle the mutation busy state and a deliberate input is serialized behind an active read. The new regression test covers that interleaving. Final full browser and central integration reruns passed. An initial test helper name conflicted with Laravel's inherited `post()` method; it was renamed before the final backend runs.

## Limits and manual verification

Run `npm.cmd run test:central:integration` for the shortest isolated demonstration. For interactive use, follow [Phase 7 setup](deployment/phase-7.md): provision a separate private central credential, enable mock synchronization, configure an explicitly demonstration-only authority rate, and start `smartcycle:sync <device> --watch`. The mock authority database must remain separate from local kiosk SQLite. Test services are stopped by the runner; private test databases are retained under ignored `.tools/browser-*` for inspection.

No real central backend deployment or network integration was verified. The in-process mock adapter provides Laravel-compatible response bodies; the HTTPS mock adapter is tested with HTTP fakes. Static development tokens are not production enrollment, rotation, expiry or attestation. The future central project must implement these controls plus resident authentication, QR expiry/replay rules, verified event provenance, approved rates, production ledger transactions, rewards authorization and portal endpoints.

No real hardware was activated, no motor command is part of sync, no offline real acceptance was approved, and no simulated receipt is labelled as real cloud confirmation. No Phase 8 work was started.
