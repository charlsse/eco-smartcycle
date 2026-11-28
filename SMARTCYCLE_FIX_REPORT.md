# SmartCycle remediation report

Date: November 28, 2026 (Asia/Manila). This report supplements the preserved `SMARTCYCLE_SYSTEM_AUDIT.md`; it does not rewrite the original audit results.

## Implemented changes

| Audit issue | Resolution |
| --- | --- |
| H-01 deposit evidence | Removed passage-to-deposit promotion. USB observations retain event provenance and cannot create physical confirmation, reward transactions or an outbox proposal. Central rejects new USB credit claims irrespective of configured rate. Existing identical receipts replay without rewriting historical balances; conflicting retries fail. |
| M-01 kiosk overflow | Bounded viewport shell with a scrollable main region, compact illustration and fixed header/footer. Required controls remain available. Fit, touch-target and bilingual cases are rerun at 1920×1080, 1366×768 and 1280×800. |
| M-02 dependencies | Compatible lint-tooling updates replaced the vulnerable minimatch chain. npm advisory scan reports zero vulnerabilities; Composer reports no advisories/abandoned packages. |
| M-03 regression drift | Corrected obsolete labels, password-versus-OTP flow expectations, explicit mock-driver settings, history-update waits, gateway binding and committed reconnect waits. Test screenshots now go to ignored output folders. Production verification builds isolated current assets and selects a free port. |
| M-04 fault messages | Restored state-specific English/Filipino safety guidance and added sensor, unstable weight, communication timeout and gate categories without exposing technical credentials/details. Backend inhibition remains enforced. |
| L-01 formatting | Applied Pint to the PHP application/test scope and Render initializer; formatting-only files can be committed separately. |
| L-02 schema/deployment | Added transactional additive resident schema upgrade/integrity preflight, old-store preservation/rollback tests and startup preflight for existing imports. Hosted admin explains that hardware maintenance is local-only. |
| Rewards | Added a default-off, validated, versioned read-only catalog foundation. No prices, inventory or rates are invented. Redemption remains rejected pending approved debit/inventory/fulfillment rules. |
| Hardware | Preserved GPIO25/32/33/27/35. Added proposed GPIO18/19 conflict checks, two-channel mock servo configuration, independent feedback, deduplication, startup inhibition, timeouts and reviewed recovery. Physical output is still disabled. |

The actual selected board/sensors, two MG996R servos, proposed supply/converter and outstanding electrical/mechanical checks are documented in `docs/hardware/selected-components-and-servos.md`. Sensor firmware compiled with the installed ESP32 3.3.12 toolchain and ArduinoJson library: 293811 bytes program storage, 23880 bytes globals. No upload, serial-port access, movement, real SMS or public deployment occurred.

## Historical records and policies

No existing database, APP_KEY, device credential or balance was reset or replaced. Historical USB receipts remain immutable. The new `resident:review-usb-history` command reports aggregate counts/points by status without resident identifiers or balance changes. It was not run against private resident records during testing; an operator must review a backed-up store before resolving any historical claims.

Manual mode is still disabled by default. Its only supported continuation is an observation followed by bridge clearance checks. Independent collection/material evidence or an explicitly approved review workflow is still needed before real deposits or real points can be enabled. IR, weight and ultrasonic observations do not identify PET.

## Verification record

Results are recorded under `.tools/fixes-20261128/` with command arguments and exit codes. This private directory, synthetic credentials, temporary databases, build files and logs are excluded from commits. Earlier failed attempts are retained in `attempt-1`; original audit artifacts remain unchanged.

The first run hit a full C: drive and Windows paging/allocation errors. Only this run's disposable npm caches were removed. Bounded Node heaps, one browser worker and optional bounded renderer resources allowed testing to proceed without disabling browser security. A full run also exposed additional history/reconnect assertion races; their fixes retain the underlying security assertions. No unsuccessful attempt is counted as a pass.

All results below are executed checks. Exit code is 0 unless stated otherwise. Browser runs were sequential with one worker, bounded heaps and RAYON_NUM_THREADS=1 on this constrained computer. Resident files use independently provisioned disposable services/stores. No test guard was disabled to obtain these results.

| Check | Original audit | Final result | Evidence under .tools/fixes-20261128 |
| --- | --- | --- | --- |
| Kiosk/component Vitest | 96 passed / 17 files | 97 passed / 18 files | vitest-final.log |
| Local PHPUnit | 57 / 466 assertions | 58 / 468 assertions | local-final.log |
| Central PHPUnit | 76 / 486 assertions | 78 / 493 assertions | central-final.log |
| Python gateway/backup | 35 passed | 35 passed | pytest.log |
| Node serial/calibration/delivery/entry | 29 passed | 31 passed, no skips | node-final.log |
| Kiosk Playwright, all three resolutions | 35 passed / 19 failed | 54 passed | kiosk-final.log |
| Central sync browser | 1 passed / 2 failed | 3 passed | central-browser.log |
| Gateway browser | Original failed | 1 passed | gateway-repeat.log |
| Resident/admin browsers | 3 passed / 1 failed / serial skipped | 5 passed in fresh per-file fixtures | resident-final.log |
| Synthetic USB browser | 1 passed with old deposit policy | 1 passed; two observations, zero transactions/points | serial-final.log |
| Delivery-state browser | Failed obsolete OTP login | 5 scenarios passed | delivery-final.log |
| Public resident entry | 38 passed | 38 passed | public-entry.log |
| Production browser | 4 passed / 1 failed | 5 passed, initialization fails closed without API | production-final.log |
| Both TypeScript checks/builds, ESLint | Passed | Passed | results-build.json |
| Pint application/tests/central/Render | Six files failed | Passed | pint-final.log |
| npm advisory scan | Nine moderate affected entries | Zero vulnerabilities | npm-audit-final.json |
| Composer advisory scan | No advisories | No advisories/abandoned packages | composer-network-final.json |
| Sensor firmware compile | Tool unavailable in original audit | Passed with installed ESP32 toolchain | firmware.log |

An initial restricted Composer retry exited 100 because network access was unavailable; the network-enabled read-only retry exited 0. Earlier browser attempts exposed stale assertions, operation/history binding races, shared fixture interference and actual Windows allocation failures (including worker/service exits). Those failed attempts are not counted as passes. Increasing the test wait for the real 30-second deadline to 45 seconds allows scheduling margin; it does not shorten a safety timeout. The gateway test sends the required same-origin header and reads the actual submission.connected field. The production test checks the current fail-closed state and retains all protected-control assertions.

Docker is unavailable, so container startup/import/TLS termination remains BLOCKED. pip-audit is not installed; no Python advisory-clean claim is made. Firmware compilation is software evidence only. All business-data tests used generated accounts and disposable stores.

## Updated readiness using the original rubric

PASS=1, PARTIAL=0.5, other statuses=0 across ten equally weighted areas per subsystem. This is an evidence-weighted estimate, not measured source completion.

| Area | PASS / PARTIAL / zero-credit | Estimate |
| --- | --- | --- |
| Frontend | 9 / 1 / 0 | 95% |
| Backend | 8 / 2 / 0 | 90% |
| Database | 8 / 2 / 0 | 90% |
| Cybersecurity | 7 / 2 / 1 hardware-dependent | 80% |
| Resident Portal | 7 / 3 / 0 | 85% |
| Admin | 8 / 1 / 1 blocked | 85% |
| Hardware integration software | 7 / 2 / 1 missing | 80% |
| Overall software | Unweighted mean: 605 / 7 | 86% rounded |
| Physical acceptance | 0 of original ten areas physically verified | 0% verified |

The frontend gains verified fit, current regression coverage and touch interactions; complete linguistic review remains partial. Backend rewards now have a safe catalog foundation but not a complete business workflow; deployment remains partial. Database scores remain bounded by central relational enforcement and coordinated restore. Security gains a closed USB-credit path; full deployed TLS/secret exposure review, complete dependency inventory and physical tamper evidence remain incomplete. Portal rewards remain partial and actual provider/phone use is unverified. Admin and hardware software retain the original remaining touch-navigation, physical-reading, real-timing and autonomous-material limitations. No aggregate score authorizes real deposits, redemption or unattended hardware.


## Reviewed file inventory

This includes relevant pre-existing user edits preserved as the baseline, new implementation/tests, documentation and the preserved audit. Private environments, databases, credentials, logs, builds and .tools artifacts are excluded.

- `ARCHITECTURE.md`
- `README.md`
- `SMARTCYCLE_CONTEXT.md`
- `SMARTCYCLE_FIX_REPORT.md`
- `SMARTCYCLE_SYSTEM_AUDIT.md`
- `apps/central-api/.env.example`
- `apps/central-api/AdminController.php`
- `apps/central-api/ResidentSchema.php`
- `apps/central-api/admin-routes.php`
- `apps/central-api/admin/admin.js`
- `apps/central-api/admin/index.html`
- `apps/central-api/console.php`
- `apps/central-api/tests/AdminApiTest.php`
- `apps/central-api/tests/ResidentApiTest.php`
- `apps/central-api/tests/ResidentSchemaTest.php`
- `apps/kiosk/package.json`
- `apps/kiosk/src/App.tsx`
- `apps/kiosk/src/components/HardwareStatus.test.tsx`
- `apps/kiosk/src/components/HardwareStatus.tsx`
- `apps/kiosk/src/components/ResidentLink.tsx`
- `apps/kiosk/src/components/TransactionSummary.test.tsx`
- `apps/kiosk/src/components/TransactionSummary.tsx`
- `apps/kiosk/src/hardware/DurableHardwareAdapter.ts`
- `apps/kiosk/src/hardware/controller.ts`
- `apps/kiosk/src/hardware/models.ts`
- `apps/kiosk/src/i18n/attract.ts`
- `apps/kiosk/src/i18n/bottle.test.ts`
- `apps/kiosk/src/i18n/bottle.ts`
- `apps/kiosk/src/i18n/session.ts`
- `apps/kiosk/src/screens/BottleWorkflow.tsx`
- `apps/kiosk/src/screens/ResidentFlow.tsx`
- `apps/kiosk/src/session/approvedFlow.test.ts`
- `apps/kiosk/src/session/controller.ts`
- `apps/kiosk/src/styles.css`
- `apps/local-api/.env.example`
- `apps/local-api/app/Http/Controllers/KioskController.php`
- `apps/local-api/app/Http/Controllers/KioskLinkController.php`
- `apps/local-api/app/Http/Middleware/IdempotentWrite.php`
- `apps/local-api/app/Services/DemoPoints.php`
- `apps/local-api/app/Services/GatewayBridge.php`
- `apps/local-api/app/Services/GatewayProtocol.php`
- `apps/local-api/app/Services/KioskOperations.php`
- `apps/local-api/app/Services/ResidentAuthority.php`
- `apps/local-api/app/Services/RewardCatalog.php`
- `apps/local-api/config/resident.php`
- `apps/local-api/routes/api.php`
- `apps/local-api/routes/console.php`
- `apps/local-api/tests/Feature/GatewayBridgeTest.php`
- `apps/local-api/tests/Feature/RewardCatalogTest.php`
- `apps/local-api/tests/Feature/SerialBridgeTest.php`
- `apps/serial-bridge/servos.example.json`
- `apps/serial-bridge/src/gateway.mjs`
- `apps/serial-bridge/src/main.mjs`
- `apps/serial-bridge/src/servos.mjs`
- `apps/serial-bridge/src/transport.mjs`
- `apps/serial-bridge/src/weight-setup.mjs`
- `apps/serial-bridge/tests/serial.test.mjs`
- `apps/serial-bridge/tests/servos.test.mjs`
- `deployment/render/initialize.php`
- `docs/architecture/deposit-verification.md`
- `docs/deployment/schema-preflight.md`
- `docs/hardware/live-sensor-commissioning.md`
- `docs/hardware/selected-components-and-servos.md`
- `docs/hardware/usb-serial-integration.md`
- `firmware/esp32-usb/esp32-usb.ino`
- `firmware/esp32-usb/servo_config.example.h`
- `package-lock.json`
- `packages/contracts/schemas/v1/esp32-usb-events-1.schema.json`
- `packages/contracts/schemas/v1/hardware-event-proposal.schema.json`
- `packages/contracts/src/hardware.ts`
- `packages/contracts/src/local.ts`
- `playwright.central.config.ts`
- `playwright.config.ts`
- `playwright.gateway.config.ts`
- `playwright.production.config.ts`
- `playwright.resident.config.ts`
- `playwright.resources.ts`
- `scripts/dev-hardware.mjs`
- `scripts/dev-resident-cloudflare.mjs`
- `scripts/test-browser.mjs`
- `scripts/test-production.mjs`
- `scripts/test-resident-delivery-browser.mjs`
- `scripts/test-resident.mjs`
- `tests/browser/bottle.spec.ts`
- `tests/browser/carousel.spec.ts`
- `tests/browser/keyboard.spec.ts`
- `tests/browser/session.spec.ts`
- `tests/browser/visual-audit.spec.ts`
- `tests/central-browser/sync.spec.ts`
- `tests/gateway-browser/gateway.spec.ts`
- `tests/production/maintenance.spec.ts`
- `tests/production/scanner.spec.ts`
- `tests/resident-browser/admin.spec.ts`
- `tests/resident-browser/kiosk-registration.spec.ts`
- `tests/resident-browser/portal.spec.ts`
- `tests/resident-browser/serial.spec.ts`

## Remaining requirements

- No approved live reward prices/rates, inventory, debit, cancellation or fulfillment policy exists. Catalog display does not enable redemption.
- Real PET/material recognition and independent collection/position/reset evidence are uncommissioned.
- Servo roles, safe positions, electrical characteristics, actual power supply/converter ratings, wiring and emergency-stop/mechanical behavior require physical review. Mock fixture angles are not installation guidance.
- Real SMS delivery, actual phone/TLS access, Docker runtime and coordinated deployed restore still require environment-specific acceptance. No external hosting was changed.
- Python protocol/backup tests are available; a dedicated Python advisory scanner is not assumed installed. Absence of a scan is not a clean-vulnerability claim.

## Git delivery

Existing remote: `origin`, `https://github.com/charlsse/eco-smartcycle.git`. Intended branch: `main`. Fetch showed no upstream divergence before staging. Existing user changes were preserved as the implementation baseline, with a private patch/hash snapshot retained.

Required resolvable software checks passed before committing. Reviewed staging excluded all private/test artifacts; staged diff checks passed. The implementation commits are:

| Commit | Change |
| --- | --- |
| `6c3dd85cc5163bcc196f2ede381fe4c92165715b` | fix: reject unverified USB credit and upgrade resident schemas |
| `759d71c0d4ff204ba42330217fb8620e86dc550a` | fix: fit kiosk workflows and add disabled servo simulation |
| `6e6ec6e93e078563d0894c60fea48e50116b91e6` | test: isolate browser fixtures and align safety assertions |
| `2803787c98c8d117e0e3df171c7d4f89cc3f7c74` | style: apply PHP formatting without behavior changes |
| `d79185e55694b538a677c7f151eecc88c15a735e` | chore: update lint tooling to remove minimatch advisory |

Push to existing origin/main succeeded without force or history rewriting. Remote refs/heads/main was read back and matched documentation tip `cd815865aa9a1dbfb7aee3159fac726e5a697bd1`, containing all implementation commits above. This final verification is recorded in a subsequent report-only commit; its hash is available from Git history and the delivery response. No public deployment or repository visibility change occurred.
