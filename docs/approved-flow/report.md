# Adviser-approved Figure 4 implementation report

Verified on 11 November 2026. The supplied operational sequence is the reference. This is a software implementation and isolated mock-hardware verification, not certification of a physical recycling machine.

## Workflow comparison

Previously, the kiosk identified a resident, displayed a welcome/balance screen, and then started bottle detection. Phone linking already existed but preceded inspection. The main kiosk now starts an unidentified durable inspection session and displays its phone QR only after bottle validation.

| Figure 4 step | Implementation and evidence boundary |
| --- | --- |
| Initialize | Authenticated local session admission checks the resident authority and configured QR origin. Missing authority/configuration fails closed. Existing unresolved sessions can be restored without creating a replacement. Production simulation writes remain disabled. |
| Detect bottle | Existing operation state machine requires detection before a measurement. Real IR integration remains unverified. |
| Measure weight | Existing persisted measurement is required before eligibility. Development readings are explicitly simulated. Physical HX711 stability/calibration is not certified. |
| Validate bottle | Existing eligibility/rejection events retained. Rejections cannot produce points. Detection and weight do not classify PET material. |
| Display kiosk QR | Existing backend token issuer reused. Issuance requires an eligible, connected operation and a known closed gate. QR identifies the inspected session, expires after 120 seconds, and supports regeneration/cancellation. |
| Authenticate resident | Existing mobile OTP and operator approval requirements retained. The phone and kiosk show a matching pairing code. Activation must belong to the same still-eligible local session. |
| Open gate | Local event ingestion and gateway command authorization reject unidentified residents. An ACK alone cannot record a deposit. Actual actuation remains locked. |
| Submit transaction | Existing physical-confirmation event persists one transaction and outbox entry. UI animation never creates a successful transaction. |
| Authenticate device | Existing device credential boundaries protect admission, links, events, gateway commands, and central submission. Credentials remain server-side. |
| Check duplicates | Existing event, request, operation and transaction deduplication retained. Synchronization retries preserve the original committed transaction. |
| Credit Eco-Points | Existing central ledger and receipt checks retained; pending and mock-confirmed rewards remain distinct. Production authority/rate is unavailable, so real crediting remains disabled. |
| Confirm transaction | Existing weight, confirmed deposit count and transaction status are displayed. Only authoritative mock receipts can display confirmed development points. No invented updated resident balance. |
| Standby | Phone-linked/unidentified sessions finish after confirmed safe recovery. Cancellation, rejection, timeout and disconnect retain the operation until safe recovery. Outbox records survive session completion. |

The legacy resident-first scanner is available only through explicit development diagnostics. It is retained for Phase 1–8 regression coverage and is not the primary workflow.

## Targeted changes

- Reused `POST /sessions` with an empty body for unidentified inspection; retained its existing diagnostic identification payload. No second state machine, QR service, or transaction processor was introduced.
- Bound existing link tokens to the inspected session. Authentication changes its resident ownership without replacing the operation or its measurements. Restart recovery restores the durable operation, including completion requests.
- Required measured weight before acceptance; blocked unidentified gate ACKs and gateway acceptance commands. A gateway operation with unknown gate position enters recovery instead of claiming readiness.
- Allowed a bounded 180-second eligible waiting window for the two-minute phone QR. Heartbeat loss still faults independently. Gate commands return to the normal operation timeout.
- Regeneration cancels older pending/linked codes. The link schema now retains multiple historical codes per session, while a partial unique index permits only one active link per session. An idempotent upgrade command preserves existing links, accounts, ledger records and audit references.
- Added an automatic keyboard/keypad using the native input setter and React input events. It supports selection replacement, Backspace, Clear, Shift, Space, Done, numeric fields and physical keyboard input. It temporarily suppresses the OS touch keyboard, restores field attributes on completion/unmount, closes with screen changes, and scrolls active fields above the keyboard. QR screens have no keyboard without a focused field.
- Preserved green/white/yellow branding and English/Filipino instructions. Diagnostic hardware controls require an explicit development flag. Their gate control is disabled before authentication.
- Isolated browser test runs now allocate independent loopback ports and force mock SMS settings in the resident harness. They do not use live resident accounts or hardware.

## QR deployment configuration

The normal path requires a configured HTTPS Resident Portal origin. No public origin was deployed or verified in this task. The kiosk UI, Local API and hardware gateway stay on loopback/private interfaces.

For a reviewed HTTPS prototype deployment, use the existing deployment documentation and templates:

- `deployment/nginx/resident-prototype.conf.example` for the Resident Portal and its authenticated resident/device routes.
- `deployment/nginx/kiosk.conf.example` for the machine-local kiosk.
- `docs/deployment/resident-portal.md` and `docs/prototype-integration.md` for existing credential/session boundaries and activation gates.

Set the actual approved origin in `RESIDENT_ORIGIN` on both applicable backend configurations, and configure the existing central client with its HTTPS resident driver, URL, device ID and private token file. Preserve existing APP_KEY and credentials. Enable secure cookies for HTTPS. Leave SMS and reward activation settings at their existing approved values; this change does not authorize live SMS or rewards.

Kiosk settings:

```dotenv
VITE_KIOSK_DIAGNOSTICS=false
VITE_RESIDENT_LINKING=true
VITE_ALLOW_LOOPBACK_LINKS=false
```

`VITE_KIOSK_DIAGNOSTICS=true` exposes mock controls only in Vite development mode. Keeping `VITE_RESIDENT_LINKING=true` still exercises the new bottle-first flow. The historical scanner additionally requires linking disabled and the simulated scanner configured. Production builds never display diagnostic controls.

`RESIDENT_ALLOW_LOOPBACK_LINKS=true` plus `VITE_ALLOW_LOOPBACK_LINKS=true` are explicit isolated-test exceptions, not real phone deployment settings. A phone scanning its own loopback URL cannot reach the kiosk's computer. The test harness supplies these exceptions only to its temporary processes.

### Existing resident database upgrade

Existing deployed databases were not modified. Before running the new flow against an existing database, stop admissions, finish/recover outstanding physical operations, pause writers and create an integrity-checked private SQLite backup using `scripts/backup-sqlite.py`. Do not copy only the main file of a live WAL database.

Then, with the intended existing central environment selected:

```powershell
Push-Location C:\xampp\htdocs\SmartCycle\apps\central-api
& ..\..\.tools\php\php.exe artisan resident:upgrade-links
Pop-Location
```

The command changes only the links table's session uniqueness/indexes, copies all link rows, and commits atomically. It is repeatable and does not regenerate APP_KEY or reset any accounts, points or transactions. It was tested on a temporary old-schema database. New isolated databases use the updated schema automatically. Do not run `resident:install` over an existing database.

## Verification results

| Check | Result |
| --- | --- |
| Kiosk Vitest | 67 tests passed, including the new inspection-session and keyboard checks |
| Local Laravel PHPUnit | 41 tests, 366 assertions passed |
| Resident/central PHPUnit | 44 tests, 268 assertions passed, including OTP, replay/expiry, URL restrictions, regeneration and old-schema upgrade |
| Python gateway pytest | 35 tests passed |
| Existing kiosk Playwright suite | 51 passed at 1920×1080, 1366×768 and 1280×800 |
| New touchscreen Playwright checks | 3 passed, one at each target size |
| Resident phone-linking/browser suite | 2 passed; includes registration, OTP sign-in with QR preservation, eligibility approval, regeneration, simulated deposit, restart recovery, pending rewards, idempotent confirmation, replay rejection and responsive portal layouts |
| Gateway integration Playwright | 1 passed |
| Central synchronization Playwright | 3 passed |
| Production browser checks | 5 passed; unavailable services fail closed and diagnostics remain hidden |
| Both frontend builds and kiosk ESLint | Passed |

Changed PHP files passed targeted Pint validation. The broader repository Pint check also reports pre-existing formatting issues in `CentralSyncTest.php` and `GatewayBridgeTest.php`; unrelated files were not reformatted.

Early integration failures exposed the historical one-link-per-session constraint, fixed test ports and a keyboard layout change swallowing submit taps. These were corrected before the successful final runs. Browser tests exercised generated QR images and opened their issued URLs; an actual phone-camera scan over a public HTTPS deployment was not performed.

Screenshots in `screenshots/` show QR identification, keyboard and numeric keypad at the three target sizes. QR screenshots are isolated test artifacts with expired temporary tokens, not reusable credentials.

## Physical-operation blockers and exact verification order

1. Keep real admission, motors and crediting disabled. Confirm the installed ESP32 model, reviewed GPIO map, power isolation, voltage levels, grounding, emergency stop and mechanical bottle retention with the hardware operator. No real motor was actuated and no SMS was sent by this work.
2. Inspect independent gate-position, deposit and safe-reset feedback. If these are absent, install and validate an approved evidence method before any real acceptance/crediting. Command ACKs, animations, IR presence and a falling weight are not substitutes.
3. With actuator power disconnected, follow `firmware/esp32-commissioning/README.md` and the existing hardware commissioning procedure. Verify IR polarity/debounce, HX711 calibration with known masses and holdout checks, stable-weight limits, overload/drift, bin sensing, disconnects and power-loss recovery. Record the observed tolerances; none were invented here.
4. Approve and configure the acceptance policy. Document that IR and weight alone cannot establish PET identity. The current receive-only diagnostic firmware does not emit trusted business deposit confirmations and must not be relabelled as a transaction protocol.
5. Complete reviewed transaction firmware, authenticated gateway integration, command deduplication, gate interlocks and physical feedback verification. Existing real serial/motor locks remain in place; this task does not authorize removing them or flashing the board.
6. Upgrade the existing link schema from a verified backup as above. Deploy the approved HTTPS Resident Portal and authenticated API only. From a phone on the intended network, verify TLS, OTP sign-in, pending/suspended resident rejection, matching pairing codes, expiry, regeneration, cancellation and token replay prevention. Verify kiosk/local/gateway routes remain inaccessible publicly.
7. Under explicit hardware safety approval, test rejection, pre-authentication retention, authenticated gate operation and independently confirmed deposit. Interrupt power/network at each stage, restore services, inspect the durable journal/outbox and confirm that resets retain unresolved operations and never replay uncertain motor commands.
8. Configure the approved production rewards authority and conversion policy only after its review. Verify device rejection, ownership, duplicate transaction rejection, one ledger credit per physical deposit, authoritative confirmation and safe return to standby. Mock confirmation rates are demonstration settings and must not be promoted to real policy.

Until these deployment and hardware gates are satisfied, the demonstrated end-to-end sequence remains a development prototype, with real physical acceptance and real Eco-Points crediting blocked.
