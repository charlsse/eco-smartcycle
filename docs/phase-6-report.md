# Phase 6 implementation and verification

Phase 6 is complete as an opt-in, mock-only local communication architecture. No USB port, ESP32, motor, load cell or physical confirmation sensor was exercised. The proposed firmware contract is not a claim about installed firmware.

## Implemented

- Typed Python configuration, locked serial interface, configurable candidate port/baud, mock transport and explicit mock injection utility.
- Versioned JSON envelope/schema, bounded UTF-8 NDJSON framing, exact payload validation, UUIDs, operation correlation, timestamps, ordered sequences and duplicate detection.
- Authenticated IPv4-loopback API with Host/Origin restrictions and bounded requests; no browser gateway credential or public mechanical endpoint.
- SQLite gateway event/command journal with exclusive process ownership, heartbeat deadlines, reconnect backoff, operation timeouts, explicit ACKs, latched failure and recovery. Reconnection never replays an uncertain motor proposal.
- Laravel gateway client, bridge, trusted developer CLI commands, receipt/command/cursor migration, independent event validation, retained rejected receipts and bridge watchdog. Browser event injection/recovery routes are denied in gateway mode.
- Authenticated React snapshot polling with serialization, deduplication, operation ordering and reconnect backoff. Animations follow committed Laravel state. Direct hardware simulation controls are hidden in gateway mode.
- Same-opening rejection/removal, separate ACK/gate/deposit states, and correlated explicit reset. Only physically confirmed mock deposits enter existing Phase 5 proposal rules; no new rewards authority or real cloud synchronization was added.

## Main files

| Area | Files |
| --- | --- |
| Python | `apps/hardware-gateway/src/smartcycle_gateway/{config,protocol,transport,journal,gateway,server,mock_cli}.py` |
| Backend | `apps/local-api/app/Services/{GatewayClient,GatewayProtocol,GatewayBridge,KioskOperations}.php`, `config/gateway.php`, `routes/console.php`, `KioskController.php` |
| Persistence | `apps/local-api/database/migrations/2026_10_29_000003_create_gateway_journal.php` |
| Frontend | `apps/kiosk/src/hardware/{LocalEventDelivery,DurableHardwareAdapter}.ts`, gateway adapter configuration and workflow status |
| Contract | `packages/contracts/schemas/v1/esp32-message-proposal.schema.json` |
| Verification | Python protocol/gateway/HTTP tests, Laravel `GatewayBridgeTest.php`, frontend delivery tests, `tests/gateway-browser/gateway.spec.ts`, isolated test runners |

## Actual checks

| Check | Result |
| --- | --- |
| Laravel migrations | All three migrations applied; gateway journal is batch 3. Existing kiosk data preserved. |
| Laravel tests | 27 passed, 214 assertions |
| Laravel Pint | Passed |
| Python pytest | 29 passed |
| Mock gateway CLI startup and help | Passed |
| TypeScript type-check | Passed |
| ESLint | Passed |
| Vitest | 60 passed across 7 files |
| Production build | Passed |
| Existing browser regressions | 45 passed across 1920x1080, 1366x768 and 1280x800 |
| Python → Laravel → React integration | 1 passed, including ACK vs deposit, rejection/removal/reset, heartbeat loss/reconnect and safe session completion |
| Production scanner protection | 1 passed; test runner exits normally |

An earlier browser regression run timed out waiting for the second bottle's eligibility control at 1280x800. The full rerun passed all 45 cases without changing that test or weakening the operation timeout. This isolated timing failure was not reproduced; it is recorded rather than treated as a diagnosed fix. The production preview initially hung during Windows shell cleanup after its assertion passed; its runner now owns and stops the preview process directly, and the rerun completed normally.

Automated integration runs used isolated SQLite files and credentials under ignored `.tools/browser-*`. They stopped their services. The existing development gateway setting remains opt-in; no actual development credentials were replaced or printed.

## Run and review

Follow [Phase 6 setup and recovery](deployment/phase-6.md). The shortest full-path check is `npm.cmd run test:gateway:integration` from the root. The guide documents gateway credentials, environment variables, Python startup, Laravel watcher, explicit mock event/command inputs, recovery, and all test commands. The production check uses isolated port 5176; gateway integration uses 8001, 5175 and 8766.

See [architecture](../ARCHITECTURE.md), [proposed message protocol](hardware/esp32-protocol.md), and [firmware responsibilities, sensor gaps and hardware checklist](hardware/firmware-verification.md).

## Limits and next-phase prerequisites

SerialTransport deliberately refuses to open/write/read real hardware. PySerial is a candidate only. Pin assignments, power/wiring, safe gate position, sensor placement/calibration, material eligibility, physical deposit/removal confirmation, firmware clock/boot identity and device authentication need verification. Human testing approval remains required before any real hardware activation.

The local HTTP service and watcher are development processes, not a production service installation. Gateway mode is restricted to local/testing Laravel environments. Polling is the chosen delivery fallback for the current single-process backend; SSE/WebSockets and production deployment hardening are deferred. Journal replacement or unresolved command outcomes require explicit reconciliation, not database deletion or automatic replay.

No Phase 7 features were implemented.
