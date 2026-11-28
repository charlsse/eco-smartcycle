# E.CO SmartCycle System Audit and Completeness Assessment

Audit date: November 28, 2026, Asia/Manila. Target: `C:\xampp\htdocs\SmartCycle`, including its pre-existing uncommitted changes.

## 1. Executive assessment

**The software has a functioning, substantially tested recycling/account workflow, but it is not ready for an unconditional production or complete physical-prototype claim.** Backend and component suites passed. Actual local browser runs verified resident registration, password recovery, Remember Me, QR pairing, simulated recycling, durable records, authoritative demonstration points, administration and synthetic USB integration. Browser regression suites also exposed real layout problems and considerable test/documentation drift.

The most significant integrity issue is optional manual-passage handling: a limited USB passage observation can become `physical_confirmed=true` and accepted eligibility, without the normal gate-confirmation path or independent material/deposit evidence. With an authority-side per-bottle rate configured, that provenance can produce confirmed points. This is a **High design risk**, conditional on configuration and authenticated machine access, not evidence of an anonymous remote exploit.

Key results:

- Vitest: **96 passed**, 17 files.
- Local API PHPUnit: **57 passed, 466 assertions**.
- Central API PHPUnit: **76 passed, 486 assertions**.
- Python gateway/backup tests: **35 passed**.
- Node serial/calibration/delivery/entry tests: **29 passed**, no skips.
- Public resident entry: **38 checks passed** using real Laravel sessions/CSRF and non-delivering SMS.
- Main kiosk Playwright: **35 passed, 19 failed** across three resolutions.
- Original resident Playwright: **3 passed, 1 failed, 1 skipped**. A test-only wording correction allowed both portal cases to pass in a subsequent run.
- Original central Playwright: **1 passed, 2 failed**. The 1280×800 case passed with a fresh isolated database; the 1366×768 run exposed overflow.
- Synthetic USB/resident browser: **1 passed**, including two unique records without unapproved points.
- Added isolated admin browser test: **1 passed**.
- Original Python gateway browser: **failed**. A supplemental run passed after explicitly selecting the mock driver, replacing obsolete presentation assertions, and waiting for asynchronous operation binding. No production changes were made.
- Production browser: **4 passed, 1 failed** on an obsolete heading. The scanner/protected-screen assertions passed in a supplemental copy with that heading expectation updated.
- Both frontend production builds, both TypeScript checks and kiosk/contracts ESLint: **passed**.
- Pint: **failed** on six PHP files.
- npm advisory check: **9 moderate affected dependency entries**, rooted in a development-tooling `minimatch` advisory; no high/critical entries reported. Composer: **no advisories or abandoned packages reported**.

Estimated evidence-based software readiness: **81%**, using the explicit rubric in Section 12. Verified physical readiness: **0% of the physical acceptance checklist completed in this audit**. That does not mean no hardware has been assembled; hardware was unavailable and no physical result is claimed.

## 2. Scope, safety and methodology

This audit combined source/schema/deployment review with executed unit, feature, protocol, browser and build checks. It builds on `SMARTCYCLE_CONTEXT.md` but adds current execution evidence rather than relying on historical pass counts.

All behavior-changing tests used in-memory databases, OS temporary files or unique `.tools/resident-*` / `.tools/browser-*` environments. Mock provider responses, a non-delivering SMS double, Python mock transport and a synthetic serial board supplied external inputs. No real SMS, physical serial device, firmware upload or public deployment was used. No production safeguard was disabled to manufacture a pass.

Existing source files and uncommitted edits were preserved. Pre-audit SHA-256 hashes were recorded for tracked files. Some original browser tests unexpectedly rewrote documentation screenshots; nine affected tracked PNGs were restored only after verifying that their original hashes exactly matched the corresponding Git blobs. Later tests used copies whose screenshot destinations were redirected to the audit directory. The recorded comparison returned **no tracked-file differences**. No existing database was reset or overwritten.

Temporary tests, logs, copied configurations, builds and synthetic credentials are under `.tools/audit-20261128` and the isolated launcher directories. Treat those directories as private test artifacts. No credential or real resident record is included in this report.

The restricted Windows execution account later stopped launching processes with error 1909. Remaining isolated checks ran through approved execution outside that account. Initial npm/Composer advisory requests also needed approved network-capable execution. These infrastructure failures are recorded separately from application failures.

### Status definitions

| Status | Meaning in this report |
| --- | --- |
| PASS | The stated behavior succeeded in executed checks; applies only to that tested scope |
| FAIL | An executed check failed, or a tested outcome violates its stated acceptance requirement |
| PARTIAL | Implementation or verification exists but does not cover the complete requirement |
| MISSING | Required functionality is absent, rather than merely untested |
| BLOCKED | A needed dependency/environment was unavailable |
| HARDWARE REQUIRED | Physical behavior cannot be established with software fixtures |

A failed obsolete assertion remains a failed original test. Supplemental success is listed separately; it does not rewrite the original result. A software simulation PASS never establishes physical evidence. These tests are broad but do not exhaust every input, race, browser, language string or deployment combination.

## 3. System completeness and integration

The repository contains two React applications, a Laravel machine API, a separate central/resident Laravel bootstrap sharing PHP services/runtime, a JavaScript admin console, Python mock gateway, Node USB bridge, shared contracts and ESP32 firmware candidates. SQLite is implemented; a future MySQL architecture is not an existing database backend.

The executed paths demonstrate real integration between browser, API and disposable databases. The complete demonstration path is:

`registration/verification -> password sign-in -> approval -> QR claim/activation -> validated mock bottle events -> local transaction/outbox -> central synchronization -> resident history and confirmed demonstration balance`.

The synthetic USB path also reaches local/central recording, but uses manual-passage semantics and an empty approved points rate. Its success establishes software connectivity and duplicate prevention, not correct sensing or real collection.

### Feature verification matrix

| Feature | Status | Evidence and limits |
| --- | --- | --- |
| Kiosk idle branding and touch entry | PASS | Browser health cases, production welcome and component suites |
| Automatic promotional slides | PARTIAL | Rendered English/Filipino slides passed; automatic-loop case fails an outdated one-button expectation |
| English/Filipino kiosk content | PARTIAL | Both languages exercised; not a linguistic review of every message; some fault context is deliberately replaced by generic text |
| Kiosk registration and touch keyboard | PASS | Original kiosk-registration browser case and component tests |
| Simulated numeric weight keyboard regression | FAIL | Existing test cannot find the old `Simulated weight (g)` label; numeric scenario is not completed by that test |
| Kiosk layouts at target sizes | FAIL | Overflow assertions fail at 1366×768 and in an offline view at 1280×800 |
| Protected navigation and identity clearing | PASS | Browser deep-link, history, inactivity and component/API checks |
| Cancellation during occupied processing | PARTIAL | Backend/controller coverage passes; original browser checks stop at old wording |
| Registration and mobile verification using doubles | PASS | Central tests and browser registration |
| Password login and logout | PASS | Central tests, public entry and resident browsers |
| Password enrollment/recovery | PASS | Original password browser and central tests |
| Remember Me restoration/revocation | PASS | Original password browser, server records and cookie tests |
| Real SMS delivery | BLOCKED | No permitted live send performed; doubles cannot establish carrier/phone delivery |
| Approval, suspension and device access changes | PASS | Admin API suite and isolated admin browser; link/auth revocation tested server-side |
| QR creation, claiming and pairing | PASS | Resident and synthetic serial browsers; central/approved-flow tests |
| QR expiry, reuse and ownership denial | PASS | Automated negative API cases; no physical camera test |
| Profile and resident history | PASS | Supplemental portal flow and API checks |
| Correct resident credit and duplicate protection | PASS | Central/local tests and supplemental end-to-end demonstration |
| Reward catalog | MISSING | Backend supplies no usable program catalog; frontend explains unavailability |
| Redemption, inventory and fulfillment | MISSING | Disabled UI and rejecting endpoint; not a complete rewards subsystem |
| Local machine authentication/authorization | PASS | Negative feature/browser requests, device scoping and gateway boundary tests |
| Standard simulated bottle state machine | PASS | Component, local API and successful browser acceptance/rejection cases |
| Fault-specific resident instructions | PARTIAL | System stops, but current rendering hides bin-full/device-failure details |
| Atomic event/transaction/outbox persistence | PASS | Local transaction and restart/rollback tests |
| Central offline retry and receipt reconciliation | PASS | API tests plus successful 1920×1080 and fresh 1280×800 browser runs |
| Sync worker leases and duplicate acknowledgments | PASS | Local `CentralSyncTest` cases |
| Python gateway transport end-to-end | PASS | Supplemental isolated gateway browser passes; original launcher/assertions remain defective |
| USB framing, calibration and synthetic observation path | PASS | Node tests, local serial tests and synthetic browser |
| Manual-passage physical evidence policy | FAIL | Tested passage becomes a deposit while gate remains unknown; see H-01 |
| Independent PET/material identification | MISSING | IR/mass/distance cannot implement it; no classifier/material sensor path is established |
| Actual IR/HX711/ultrasonic performance | HARDWARE REQUIRED | Fixtures establish algorithms only |
| Servo/gate/deposit/reset safety | HARDWARE REQUIRED | No physical actuation or independent feedback verification |
| Admin login, overview, search and tabs | PASS | Added browser case, no JavaScript page errors in that case |
| Admin resident/device dialogs and auditing | PASS | Browser approval/disable/cancel plus API audit tests |
| Admin CSV export | PASS | Browser request and API export tests; export is all records, not current search |
| Admin responsive document width | PASS | 390/768/1440 captures had matching document/viewport widths; not every mobile navigation gesture tested |
| Hosted admin maintenance diagnostics | PARTIAL | Endpoint is intentionally local-only; hosted admin cannot use it as a remote hardware console |
| Consistent SQLite backup | PASS | Python test includes committed WAL, reads restored row and rejects overwrite/self-backup |
| Whole-system disaster restore | PARTIAL | No complete deployed multi-store restore drill performed |
| Production frontend build and scanner restrictions | PASS | Builds and supplemental production check |
| Docker container runtime | BLOCKED | Docker executable unavailable |
| Firmware compilation | BLOCKED | Arduino CLI not available on PATH; no compiler/toolchain result asserted |
| Public HTTPS/mobile deployment | BLOCKED | No isolated hosted target provisioned or live deployment authorized |

Normal current login is mobile/password. Registration OTP verification does not approve an account or sign the resident into the kiosk. The public UI's rewards sections are honest placeholders, not working redemption. The admin maintenance screen gives operator guidance and diagnostics; it does not actuate hardware.

## 4. Actual commands and results

All commands below ran from the repository root unless stated otherwise. Windows shell log redirection is omitted for readability. Logs named below live in `.tools/audit-20261128/`.

| Command/check | Actual result | Log |
| --- | --- | --- |
| `node --version` | Node 24.15.0 | Initial tool output |
| `.tools/php/php.exe --version` | PHP 8.5.12 | Initial tool output |
| `npm.cmd test` | PASS: 96 tests, 17 files | `vitest.log` |
| `.tools/php/php.exe apps/local-api/vendor/phpunit/phpunit/phpunit -c apps/local-api/phpunit.xml` | PASS: 57 tests, 466 assertions | `local-phpunit.log` |
| Same PHPUnit executable with `-c apps/central-api/phpunit.xml` | PASS: 76 tests, 486 assertions | `central-phpunit.log` |
| `apps/hardware-gateway/.venv/Scripts/python.exe -m pytest apps/hardware-gateway/tests -q` | PASS: 35 | `pytest.log` |
| `node --test apps/serial-bridge/tests/*.test.mjs scripts/test-otp-delivery.mjs scripts/test-cloudflare-entry.mjs` | PASS: 29; zero failures/skips | `node.log` |
| `npm.cmd run lint` | PASS; kiosk/contracts scope | `lint.log` |
| `npm.cmd run typecheck` | PASS; kiosk | `typecheck.log` |
| `npm.cmd run typecheck --workspace @smartcycle/resident-portal` | PASS | `portal-typecheck.log` |
| `.tools/php/php.exe apps/local-api/vendor/laravel/pint/builds/pint --test apps/local-api/app apps/local-api/tests apps/central-api` | FAIL: six files need formatting | `pint.log` |
| `npm.cmd run build --workspace @smartcycle/kiosk -- --outDir ../../.tools/audit-20261128/kiosk-dist` | Vite reported successful build; shell warned on stderr | `build-kiosk.log` |
| Equivalent resident build into `portal-dist` | Vite reported successful build; shell warned on stderr | `build-portal.log` |
| `node node_modules/typescript/bin/tsc --noEmit -p apps/kiosk/tsconfig.json` and resident equivalent | Both exit 0 | `build-*-confirmed.log` |
| `node node_modules/vite/bin/vite.js build apps/kiosk --outDir <audit>/kiosk-dist` and portal equivalent | Both exit 0 | `vite-*-confirmed.log` |
| `node scripts/test-resident-entry.mjs` | PASS: 38 actual entry checks | `public-entry.log` |
| `node scripts/test-resident.mjs` | 3 PASS, 1 FAIL, 1 SKIP | `resident-browser.log` |
| `node scripts/test-browser.mjs --gateway` | FAIL: 90-second timeout before Continue-to-recycling | `gateway-browser.log` |
| `node scripts/test-browser.mjs --central` | 1 PASS, 2 FAIL | `central-browser.log` |
| `node scripts/test-browser.mjs --config .tools/audit-20261128/playwright.config.ts` | 35 PASS, 19 FAIL; 54 cases; 8.2 minutes | `kiosk-browser.log` |
| `node scripts/test-resident.mjs --serial serial.spec.ts --config .tools/audit-20261128/playwright.resident.config.ts` | PASS: 1 synthetic USB browser case | `serial-browser.log` |
| Same resident launcher, `audit-admin.spec.ts`, audit resident config | PASS: 1 additional admin case | `admin-browser.log` |
| Same resident launcher, `portal.spec.ts`, audit config, test-only current wording | PASS: 2 portal cases | `resident-supplemental.log` |
| Central launcher, audit central config, `--project 1280x800` | PASS: 1 fresh-database case | `central-fresh-1280.log` |
| `node node_modules/@playwright/test/cli.js test --config <audit>/playwright.production.config.ts` against audit-build preview | 4 PASS, 1 FAIL | `production-browser.log` |
| Same production runner restricted to `scanner.spec.ts`, current-heading test copy | PASS: 1; remaining safety assertions retained | `production-guards-supplemental.log` |
| `node scripts/test-resident-delivery-browser.mjs` | FAIL: waits for obsolete OTP-login button, 30-second timeout | `delivery-browser.log` |
| `npm.cmd audit --json --cache .tools/audit-20261128/npm-cache` | Completed approved retry: 9 moderate entries; exit 1 denotes findings | `npm-audit-retry.json` |
| `.tools/php/php.exe C:/composer/composer.phar audit --working-dir=apps/local-api --locked --format=json --no-interaction` | Approved retry exit 0; empty advisories/abandoned arrays | `composer-audit-retry.json` |

For the supplemental gateway case, the audit runner executes the browser launcher with `GATEWAY_DRIVER=mock`, `GATEWAY_MANUAL_PASSAGE_ENABLED=false`, the audit gateway config and a 60-second test timeout. Its copied test checks the authenticated gateway connection rather than a removed display label, expects current fault/end wording, and waits for an operation ID before injecting observations. **Final result: 1 passed in 28.4 seconds**, `gateway-bind-supplemental.log`. Earlier diagnostic failures remain in `gateway-explicit-mock.log` and `gateway-supplemental.log`.

Audit orchestration and exact supplemental command construction are retained in `.tools/audit-20261128/remaining.mjs`. `supplemental-exits.json` records explicit build/supplemental exit codes. The production preview served only the audit build and was stopped by its runner. Browser launchers stopped their owned processes; existing development services were not deliberately stopped.

The original resident skip is the serial-only case when running without `--serial`; it was subsequently executed successfully in serial mode. No other skip is being treated as a pass. Tests that write to the normal dist/docs paths were routed to audit outputs where possible. The standalone production wrapper was replaced by an equivalent preview of the isolated build to preserve existing build artifacts.

## 5. Confirmed defects, regression failures and prioritized findings

### H-01 — High: manual passage can confer stronger deposit/points semantics than its evidence supports

**Classification:** confirmed implementation/design behavior; physical abuse potential not physically tested.

**Locations:** `apps/local-api/app/Services/KioskOperations.php:180`, `:212`, `:215`; `apps/local-api/app/Services/ResidentAuthority.php:242`, `:262`; `apps/local-api/tests/Feature/SerialBridgeTest.php:128`.

When manual passage is enabled, an authenticated, linked operation's `passage_observed` event becomes `deposit_confirmed`, accepted eligibility and `physical_confirmed=true`. The executed serial feature test explicitly asserts a deposit while `gate_state='unknown'`, and the browser fixture records two deposits without an approved rate. Central's USB branch issues central provenance and uses `resident.approved_points_per_bottle` when configured. Thus the path can generate confirmed points from passage evidence that does not independently establish PET identity, direction or final collection.

This is **not** an unauthenticated browser-write bypass: reviewed calibration, device/session ownership, valid measurements and central admission still constrain access. Those controls cannot make weak physical evidence stronger. No real rate or live deposit was exercised.

**Recommendation:** keep observation/supervised/manual records distinct from independently confirmed deposits; introduce an explicit reviewed policy and evidence type; do not infer material acceptance or physical confirmation merely from passage. Require authoritative review or independent collection evidence before real points. Preserve audit provenance and test rejected/ambiguous passages. Do not weaken the existing default-off gate.

### M-01 — Medium: kiosk target-resolution layouts overflow

**Classification:** confirmed browser defect against existing fit requirements.

**Locations:** `apps/kiosk/src/styles.css:130`, `:141`, `:211`; `apps/kiosk/src/screens/BottleWorkflow.tsx:21`, `:31`; `apps/kiosk/src/components/TransactionSummary.tsx:9`. Reproduction assertions: `tests/browser/session.spec.ts:8`, `tests/browser/visual-audit.spec.ts:13`, `tests/central-browser/sync.spec.ts:21`.

At 1366×768, accepted/session/inspection and central-offline flows exceed the document-height/viewport constraint. A 1280×800 local-offline capture also fails. The 1920×1080 synchronization flow succeeds; this is not a universal rendering failure. Audit screenshots include the 1366×768 inspection state.

**Recommendation:** allocate bounded space for resident identity, summary, status and development panels; test longest English/Filipino text, pending retry and safe-ending states. Preserve touch-target size and use intentional scroll containers where necessary. Re-run at every target resolution with no simulation controls hidden merely to satisfy a fit assertion.

### M-02 — Medium: known development dependency advisory

**Classification:** confirmed advisory match, not demonstrated project exploitation.

**Location:** `package-lock.json:3626`, locked `minimatch` 10.2.6, marked `dev:true`.

The registry reports [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), potential denial of service through globparts amplification. npm reports nine moderate affected package entries across the ESLint/TypeScript-ESLint/minimatch chain, not nine unrelated proven vulnerabilities. Fix availability is reported. The relevant package is development tooling; this audit did not establish an exposed production request path into the vulnerable matcher.

**Recommendation:** update the affected tooling/lockfile in a separately reviewed change, then repeat lint, type checks, builds and advisory scanning. No automatic audit fix or dependency installation was performed.

### M-03 — Medium: regression suites do not reliably describe the current UI/configuration

**Classification:** confirmed test-maintenance defect; do not interpret every failing assertion as an application defect.

**Locations and evidence:**

- `tests/resident-browser/portal.spec.ts:63` expects `Session ending safely`; current text is in `apps/kiosk/src/i18n/bottle.ts:4`. Updating only the copied assertion enabled the full portal flow to pass.
- `tests/browser/bottle.spec.ts:50`, `:58`, `:67` expect older fault/end wording. Current generic fault rendering is `apps/kiosk/src/screens/BottleWorkflow.tsx:26`.
- `tests/browser/carousel.spec.ts:30` expects one idle button but receives two.
- `tests/browser/keyboard.spec.ts:23` expects the old weight input label; current displayed input is `Weight (g)`.
- `tests/production/scanner.spec.ts:5` expects an obsolete heading. Subsequent protected-control assertions passed with only that copied heading expectation generalized.
- `scripts/test-resident-delivery-browser.mjs:28`, `:35` expects `purpose='login'` and an OTP request button on password login; it times out on the actual page.
- `scripts/test-browser.mjs:22` and its gateway environment setup do not comprehensively fix every hardware setting. The private local configuration's non-secret driver was `usb-serial`; explicitly selecting `mock` changed the observed outcome.
- `tests/gateway-browser/gateway.spec.ts:31` expects the removed `Device connected` display; its initial injection also races operation binding. Authenticated status and binding waits allowed the entire supplemental scenario to pass.
- `tests/central-browser/sync.spec.ts:25` assumes the reconciled item belongs to the present UI operation even when earlier viewport cases leave pending work. Fresh 1280×800 passed. Shared pending work is a supported explanation, not a proven application receipt bug.

**Recommendation:** make fixture environments explicit, wait on durable identifiers rather than timing/display assumptions, isolate each viewport's outbox, and assert state semantics alongside current accessibility labels. Preserve all original failure logs. Update tests in a separate approved implementation task.

### M-04 — Medium: fault detail is hidden from the resident

**Classification:** confirmed behavior/usability limitation; no evidence it permits acceptance during a fault.

**Location:** `apps/kiosk/src/screens/BottleWorkflow.tsx:26` and `:27`.

Whenever `state.failure` is present, the page replaces specific state/detail with “Kiosk temporarily unavailable” and “Please contact the administrator.” Bin-full and device-failure browser cases therefore lose actionable distinction. Backend tests still establish fault inhibition.

**Recommendation:** retain a safe, translated resident instruction and a non-sensitive diagnostic category/reference for operators. Decide explicitly whether full-bin, disconnect and timeout require different guidance; update tests to the approved behavior.

### L-01 — Low: formatting quality gate fails

**Locations:** `apps/local-api/app/Services/SupervisedLoginSms.php:1`, `apps/local-api/tests/Feature/GatewayBridgeTest.php:1`, `apps/central-api/admin-routes.php:1`, `apps/central-api/AdminController.php:1`, `apps/central-api/console.php:1`, `apps/central-api/tests/AdminApiTest.php:1`.

Pint reports line-ending, whitespace, import/order and statement-format issues. File-start references identify affected files; Pint's JSON does not identify individual line numbers. This is a release hygiene failure, not an inferred security vulnerability. Run a separate formatting-only change after preserving the user's current work.

### L-02 — Low: hosted maintenance and database upgrade assumptions need explicit handling

**Classification:** source-confirmed deployment limitations, not a remotely reproduced exploit.

`apps/central-api/AdminController.php:11` restricts maintenance to loopback and reads the sibling local API environment at `:16`. That is reasonable for a workstation but cannot supply remote kiosk readings from hosted admin. Render deliberately excludes private environment files. The hosted UI should clearly state that this tool is local-only.

`deployment/render/initialize.php:32` applies all schema files only for a fresh store; an existing import is structurally checked at `:43` for residents, not every required auth/admin table. Existing deployments need explicit additive migration/preflight. Importing an older valid SQLite file is not proof of application-schema compatibility. Verify this in an isolated container before rollout.

### I-01 — Informational: scope and documentation gaps

Rewards, autonomous PET identification and physical safety remain incomplete. Older README/architecture passages understate current portal/password/USB/hosted-admin behavior. Historical “USB never creates transactions” claims conflict with manual-passage mode. Demo IDs, a 120-point fictional balance, synthetic masses and test rates are intentional simulation values; they must not become real resident balances or accepted commissioning evidence.

No Critical vulnerability was established in this audit. No confirmed SQL injection, stored XSS, CSRF bypass, IDOR or QR replay bypass emerged in the executed cases. That statement is bounded by tested routes and inputs, not a security certification.

## 6. Hardware simulations and recovery evidence

| Requested scenario | Result | Executed evidence / boundary |
| --- | --- | --- |
| IR detection | PASS | Node synthetic samples, Laravel serial events and browser fixture |
| HX711 measurements | PASS | Stable/raw evidence tests, negative slope and range validation |
| HC-SR04 passage | PASS | Clear/blocked/clear synthetic sequences and manual-mode records |
| Valid acceptance | PASS | Mock gate/deposit sequence in API/browser paths |
| Invalid bottle/rejection/removal | PASS | Local/component tests and kiosk rejection browser cases |
| Unstable/out-of-range/forged weight | PASS | Node calibration/stability and Laravel independent recomputation tests |
| ACK versus gate/deposit distinction | PASS | Local tests and final Python gateway supplemental browser |
| Disconnect/reconnect and heartbeat loss | PASS | Python/Node/local tests; final gateway browser stops, reconnects and preserves count |
| Null, malformed and unexpected readings | PASS | Strict framing/protocol and serial fault tests |
| Duplicate/stale/reordered input | PASS | Event hash/sequence, protocol and gateway/local test cases |
| Restart during unresolved operation | PASS | DurableRestart, Python/serial journal and active-operation tests |
| Browser reload after deposit | PASS | Transaction and supplemental resident browser persistence |
| Deposit through points/history | PASS | Supplemental resident flow and central sync tests with demonstration authority |
| Actual physical sensing/collection | HARDWARE REQUIRED | No fixture can establish it |

The final Python scenario covered detection, measurement, eligibility, explicit accept ACK, independent gate-open event, deposit, correlated reset, rejection/removal, heartbeat failure/recovery and safe ending. The supplemental test changed only fixture setup/expectations and binding synchronization. It did not add an automatic deposit, relax an API guard or issue a physical command.

“Offline” tests simulate unavailable authority/lost acknowledgments and transport failures; they do not turn off the user's network. Existing deposits persist, unknown outcomes reuse frozen identities/payloads, and repeats cannot duplicate credit in the exercised cases. Offline identification/admission can correctly fail closed; durable local storage does not imply every new resident action is available offline.

## 7. Backend, database and API assessment

### API groups

| Interface | Coverage/status |
| --- | --- |
| Local `/api/health`, protected `/api/v1/health`, `/readiness` | PASS for automated health/auth checks; physical readiness remains separate |
| Local sessions, completion, next bottle | PASS in feature/browser cases; unresolved operations require safe handling |
| Local events, submission recovery/reconnect | PASS for positive/negative feature paths; USB forbids direct simulated gate/material events |
| Local links/create/status/activate/cancel | PASS through approved-flow/serial/central integration tests |
| Local registration OTP request/verify | PASS with isolated SMS doubles; real delivery BLOCKED |
| Local transaction and sync status/pending reads | PASS through persistence/sync/browser cases |
| Resident session/login/logout/password/OTP routes | PASS tested valid/invalid/purpose/recovery paths |
| Resident dashboard/transaction/profile/link claim | PASS tested ownership and workflow paths |
| Resident redemptions | MISSING business implementation; rejecting behavior is intentional |
| Device API registration/readiness/links/transactions | PASS covered by prototype/client tests; public deployment BLOCKED |
| Admin session/login/logout/data/update/export | PASS server and added browser coverage |
| Admin maintenance | PARTIAL: access restrictions tested; real readings HARDWARE REQUIRED |

This is route-group coverage, not a claim that every endpoint's full input space was fuzzed. The audit did not run destructive traffic against existing services or private accounts.

Local migrations establish restrictive foreign keys and uniqueness over active device ownership, submission transactions, event correlation, receipts and idempotency keys. The source relationship is device -> session -> bottle submission -> events/measurement -> transaction -> outbox. Central SQLite has useful unique/index constraints but more relationships are application-enforced than local SQL-enforced.

Executed tests verify duplicate prevention, rollback, immutable proposals, replayed receipts, account ownership and lease recovery. Central balance is derived from confirmed ledger entries. The authority does not accept browser-provided reward totals. The special USB branch remains the evidence-policy concern in H-01.

Backup tooling uses SQLite's backup API, includes committed WAL, checks integrity and refuses existing destinations. Its automated test reads a row from the backup as a restore check. This is good single-store evidence. Full coordinated restoration of machine store, resident ledger, gateway journal, APP_KEY, device secrets, session/cache state and blocked outbox reconciliation remains an operational drill.

SQLite load, lock contention under many simultaneous machines, long-run disk growth and cross-host replication were not stress-tested. The executed lease/concurrency tests establish specific coordination rules, not unlimited scalability.

## 8. Cybersecurity control assessment

| Control | Status | Evidence and residual scope |
| --- | --- | --- |
| Password hashing and policy | PASS | Password suite; Argon2id/bcrypt path review, explicit bcrypt byte limit; test cost settings are not production guidance |
| SQL injection prevention | PASS | Prepared queries/allowlisted table choices; isolated admin `' OR 1=1 --` search returned no records |
| Stored XSS rendering | PASS | Seeded admin name containing an image/onerror payload rendered as text; no injected image/global flag or page error |
| CSRF and exact Origin | PASS | 38 real-entry checks plus API negatives; cookies and CSRF exercised rather than entirely mocked |
| Access control and IDOR | PASS | Resident transaction, device/session, role and link-ownership negative tests |
| Authentication/session revocation | PASS | Browser recovery/logout/Remember Me and suspension tests |
| OTP brute-force/rate limits | PASS | Central tests enforce expiry/attempts/budgets; no live SMS brute force |
| QR replay/expiry | PASS | Single-use, expiry, owner/session and device checks |
| Device authentication | PASS | Missing/wrong credentials denied; browser/device boundaries separated |
| Sensitive response exposure | PARTIAL | Sanitized diagnostics, no-store/origin tests and export review; no exhaustive disk/log secret scan or public host test |
| Cookie security | PASS | Entry checks for HTTPS flags and Remember Me behavior; not an installed mobile-browser certification |
| Actual TLS termination/configuration | BLOCKED | Templates reviewed; no live deployment tested |
| Unauthorized point mutation | PARTIAL | Ordinary forged/duplicate paths denied; H-01 weakens evidence semantics under manual policy |
| npm dependency posture | FAIL | Moderate development-tool advisory remains |
| PHP advisory posture | PASS | Composer advisory result empty at audit time; not proof of absence of unknown vulnerabilities |
| Python/firmware vulnerability inventory | PARTIAL | Dependency manifests reviewed; no dedicated pip/firmware advisory scan result obtained |

The added admin browser test used an isolated generated account/database. It exercised sign-in, tabs, search, cancel/save dialogs, resident approval, device disable, export and sign-out; no browser `pageerror` occurred. At 390, 768 and 1440 widths the document did not exceed viewport width. The 390 screenshot's navigation is horizontally constrained; complete touch-navigation reachability deserves its own check rather than inferring it from width alone.

For IoT security, authenticated messages, physical integrity and server-side validation are separate concerns. This assessment follows the distinction reflected in [OWASP ISVS ecosystem requirements](https://github.com/OWASP/IoT-Security-Verification-Standard-ISVS/blob/master/en/V1-IoT_Ecosystem_Requirements.md) and [OWASP IoT guidance](https://owasp.org/projects/Internet-of-things?tab=seek-and-understand). These references inform the evaluation; no formal OWASP certification or full checklist completion is claimed.

## 9. Algorithm verification

| Algorithm | Verdict | Evidence and improvement |
| --- | --- | --- |
| Finite State Machine | PASS for normal mock path; PARTIAL overall | Transition/ownership/deadline tests pass. Separate manual-passage policy instead of granting equivalent confirmation semantics |
| Weight calibration | PASS on fixtures | Tare mean and least-squares counts/gram fit tested with multiple masses and independent holdout; certify real reference masses, mounting, drift and residuals physically |
| Stable weight | PASS on fixtures | 8–24 samples, at least 750 ms inside 1800 ms, gap/spread/mass checks and backend recomputation; test real vibration and throughput |
| Sensor debounce/passage | PASS on fixtures | Consecutive samples and threshold hysteresis; real high-speed passes and directional ambiguity remain unverified |
| SHA-256 fingerprints | PASS | Same key/body replay and changed-payload conflicts exercised. Hashes provide consistency, not proof of sensor truth |
| Idempotency | PASS | Device/key uniqueness, saved responses and duplicate events tested; exact serialized-body identity is intentional |
| Exponential backoff | PASS | Bounded retry tests; `CentralSyncWorker.php:106` uses capped `5 * 2^min(10, attempts-1)`. Add jitter/observability if operating many devices |
| Atomic outbox | PASS | Rollback/durable commit and restart cases couple proposal to persisted operation |
| Lease-based synchronization | PASS | Live lease denies a competing claim, expiry permits recovery; `CentralSyncWorker.php:55` uses a 30-second lease. Validate slow-network behavior against lease duration operationally |
| Eco-Points | PASS for configured software arithmetic; PARTIAL policy | Central recomputes configured integer per-bottle rate, duplicates do not credit twice, missing approved rate records without points. Real policy/evidence approval remains incomplete |

No AI/PET-classification algorithm is implemented by weight calibration. A plausible weight and ultrasonic sequence do not establish bottle material.

## 10. Deployment readiness

**Status: PARTIAL for a controlled software demonstration; BLOCKED for a verified container/public rollout; HARDWARE REQUIRED for an unattended recycling machine.**

Both frontend builds succeeded with Node 24 and PHP tests ran on PHP 8.5. The local API's PHP requirement is newer than some XAMPP defaults. The project should use its documented service launchers rather than exposing the repository through a general htdocs directory listing.

Render artifacts build the resident frontend separately and reuse the locked PHP runtime. Persistent disk, durable APP_KEY handling, backup import checks, private credentials, Secure cookies, canonical HTTPS origin and disabled automatic deployment are present. `.dockerignore` excludes private environments, database files, keys, node_modules/vendor and test artifacts. These are useful design protections, not a successful Docker build or public exposure test.

Before deployment, verify:

1. Docker image builds and starts in an isolated environment with correct PHP extensions and storage ownership.
2. Existing imported databases have all required additive auth/mobile/admin/delivery schemas; preserve APP_KEY and credentials.
3. Canonical origin, proxy trust, Secure cookies, resident/device boundary and no-cache responses work at actual TLS termination.
4. Public routes cannot retrieve repository files, `.env`, backups, local event APIs or transport tokens.
5. Kiosk computer runs supported Node/PHP, bounded storage, service recovery, managed browser and appropriate server-side credential injection.
6. A resident's actual phone can reach HTTPS, register/sign in, claim a QR and log out; workstation loopback tests are not that test.
7. Real SMS provider/recipient/budget settings are explicitly approved and observed; no real send occurred here.
8. Manual-passage and points policy is reviewed before any record is described as an independently verified real deposit.

No external service was changed or deployed during this audit.

## 11. Physical verification checklist

Every item below is **HARDWARE REQUIRED** and remains unverified in this audit:

1. Confirm exact ESP32 board, wiring, shared ground, 3.3 V compatibility, HX711 supply, ultrasonic echo level shifting and actuator supply isolation.
2. Test IR polarity, clear/blocked transitions, disconnection and debounce repeatability.
3. Warm up/tare the mounted load cell; capture repeated unloaded/two-reference/independent-holdout masses; measure drift, vibration, overload and saturation.
4. Validate ultrasonic distance at measured targets and actual clear/blocked/clear passage speeds; record missed passages and direction ambiguity.
5. Approve PET/material and bottle-condition policy; document any human inspection responsibility.
6. Independently sense gate position, collected deposit and clear/closed/idle reset; do not use servo ACK or a timer as outcome proof.
7. Verify emergency stop, travel limits, accessible openings, jam, bin-full and guarded actuator behavior before supervised movement.
8. Test USB loss, reboot, power failure and stale/duplicate/reordered frames during every meaningful operation stage.
9. Test accepted/rejected multi-bottle and multiple-resident sequences, cancellation, outage, restart and exactly-once central credit against observed physical results.
10. Preserve raw captures, configuration/calibration versions, operator observations and signed acceptance results; compare them with ledger/outbox/audit entries.

Firmware compilation can be done without a board once the correct toolchain and dependencies exist, but it was not completed here. No flash or motor test is implied by a software pass.

## 12. Completion estimates and methodology

These are **evidence-weighted readiness estimates**, not measured percentages of source code or guarantees of completion. Each component has ten equally weighted acceptance areas listed below. PASS earns 1; PARTIAL earns 0.5; FAIL, MISSING, BLOCKED and HARDWARE REQUIRED earn 0. Unverified items therefore do not count as passed. Percent = `(PASS + 0.5 * PARTIAL) / 10 * 100`. A partial score acknowledges implemented/tested sub-behavior only.

| Area | PASS / PARTIAL / zero-credit areas | Estimate |
| --- | --- | --- |
| Frontend | 6 PASS, 3 PARTIAL, 1 FAIL | **75%** |
| Backend | 8 PASS, 1 PARTIAL, 1 MISSING | **85%** |
| Database | 8 PASS, 2 PARTIAL | **90%** |
| Cybersecurity | 6 PASS, 2 PARTIAL, 1 FAIL, 1 HARDWARE REQUIRED | **70%** |
| Resident Portal | 7 PASS, 2 PARTIAL, 1 MISSING | **80%** |
| Administrator dashboard | 8 PASS, 1 PARTIAL, 1 BLOCKED | **85%** |
| Hardware integration software | 7 PASS, 2 PARTIAL, 1 MISSING | **80%** |
| Overall software readiness | Unweighted mean of the seven software areas: 565 / 7 | **81% rounded** |
| Physical hardware readiness | 0 of 10 physical checklist areas verified | **0% verified** |

Rubric contents:

- **Frontend:** PASS idle entry, basic routing, registration forms, resident responsive pages, admin basic rendering, basic service-error states; PARTIAL complete bilingual content review, numeric touch interaction coverage, current regression alignment; FAIL kiosk fit at required resolutions.
- **Backend:** PASS account authentication, OTP-double workflow, QR ownership, device boundary, event validation, durable transaction/outbox, authority receipts, admin APIs; PARTIAL production/deployment integration; MISSING reward/redemption business service.
- **Database:** PASS local constraints, atomic writes, event deduplication, ledger consistency, audit persistence, restart persistence, worker leases, single-store backup/restore test; PARTIAL central relational enforcement, coordinated disaster-recovery drill.
- **Cybersecurity:** PASS authentication/revocation, CSRF/Origin, authorization/IDOR cases, parameterized SQL probe, escaped XSS probe, replay/idempotency controls; PARTIAL dependency remediation/inventory and full deployed TLS/secret-exposure assessment; FAIL manual deposit evidence semantics; HARDWARE REQUIRED physical tamper/attestation verification.
- **Resident Portal:** PASS registration with doubles, password login/logout, recovery/enrollment, Remember Me, QR pairing, profile, history/balance; PARTIAL provider integration beyond doubles and actual phone deployment; MISSING usable rewards/redemptions.
- **Admin:** PASS login/role isolation, overview, tabs, search, resident management, device management, audit, export; PARTIAL complete touch-navigation validation; BLOCKED actual hardware maintenance reading.
- **Hardware software:** PASS framing, synthetic presence, calibration, weight stability, passage observations, fault/reconnect handling, mock gateway/journal recovery; PARTIAL reviewed evidence/points policy and comprehensive real-timing validation; MISSING autonomous material-identification implementation.

Percentages are intentionally overlapping by subsystem, not a project-management work breakdown. Real SMS, actual phone/TLS use and physical readings stay unverified even when their surrounding software receives partial credit. High-severity H-01 is a release blocker regardless of the aggregate percentage.

## 13. Capstone defense readiness and action plan

**Defense readiness: PARTIAL, suitable for an explicitly labeled software/simulation demonstration.** You can demonstrate accounts/password recovery, QR ownership, mock bottle sequencing, atomic records, offline retry, duplicate prevention, resident balances/history and admin controls with current evidence. Do not claim that a fixture verifies PET, a gate, a collected bottle, carrier delivery or safe autonomous mechanics.

| Priority | Action | Acceptance evidence |
| --- | --- | --- |
| P0 | Review manual-passage deposit/points semantics | Separate observation and confirmed-deposit provenance; tests demonstrate no real credit without approved independent evidence |
| P1 | Fix kiosk overflow at 1366×768 and 1280×800 | All documented states/languages remain usable with appropriate touch targets and intentional scrolling |
| P1 | Repair browser fixtures/assertions in a separate change | Original suites pass with explicit driver/config isolation, operation binding waits and per-case outboxes |
| P1 | Update vulnerable development tooling | Repeat npm audit, builds, lint and tests; document remaining advisories |
| P2 | Restore informative safe fault guidance | Approved translated bin-full/disconnect/timeout messages with passing semantic checks |
| P2 | Resolve Pint failures without mixing functional changes | Formatting gate clean; user changes preserved |
| P2 | Reconcile README/architecture/deployment docs | Current password, hosting, manual passage and limitations match source and tests |
| P2 | Exercise container and coordinated restore locally | Fresh/imported-store preflight, TLS boundary checks, successful restart/reconciliation |
| P3 | Define rewards program and implement redemption | Approved rates, catalog/inventory, atomic debit, replay protection, fulfillment/audit and negative tests |
| P3 | Commission physical system | Complete Section 11 with real captures and witnessed results |

## 14. Evidence locations and remaining limits

- Primary logs, copied tests/configs, audit builds and screenshots: `.tools/audit-20261128/`.
- Exact source-line extracts: `.tools/audit-20261128/source-line-evidence.txt`.
- Initial tracked-file hashes: `source-before.json`; restored screenshot record: `preservation.json`; comparison: `final-tracked-differences.json`.
- Additional admin probe: `.tools/audit-20261128/tests/resident-browser/audit-admin.spec.ts`.
- Gateway complete supplemental run: `gateway-bind-supplemental.log`; portal continuation: `resident-supplemental.log`.
- Underlying software/schema context: `SMARTCYCLE_CONTEXT.md`, left unchanged.

No permanent production fixes or test-suite rewrites were applied. The report does not certify every control, supply a penetration-testing guarantee, claim a public deployment, or estimate physical construction progress. Its conclusions distinguish executed results, source-confirmed behavior, remaining risks and hardware-dependent evidence.
