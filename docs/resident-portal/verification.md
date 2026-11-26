# Resident Portal verification

## SMS error clarity — 2026-11-09

Confirmed all four local services healthy. SMS submission failures previously appeared as a generic account-service outage because the central exception renderer hid every 503 message. Added a dedicated fixed public SMS-unavailable error; unexpected server errors remain redacted. Failed OTPs still invalidate their code hashes, and provider exceptions, credentials and message content remain private. Successful submission text now says requested rather than claiming the SMS was sent. Resident API/security tests passed (41 tests, 255 assertions), including sanitized exception rendering and failed-code invalidation; both isolated resident browser tests and targeted formatting passed. No actual SMS was sent, and no recipient, budget or authentication gate was changed. At inspection, the existing failed attempt still consumed the daily allowance and the gateway heartbeat was stale.

## TextBee delivery investigation — 2026-11-09

Read-only provider queries traced the previous real SMS to Android failure `111 / RIL_MODEM_ERR`: push receipt and a send attempt were recorded, but neither sent nor delivered timestamps exist. The OTP is expired/replaced. Restored mock SMS and disabled real sending after discovering that the live environment differed from the handoff. Credentials, allowlist, budgets, identities and balances were preserved. No additional real SMS was sent.

Added local CLI-only batch/device status diagnostics using read-only SQLite and GET requests, with masked output and no retries. Resident API/OTP/TextBee tests passed (40 tests, 246 assertions), local API passed (38 tests, 338 assertions), kiosk unit tests passed (62), kiosk browser regressions passed (51), resident browser integration passed on rerun (2), both frontend builds passed on rerun, and targeted PHP formatting passed. See the [investigation report](../textbee-delivery-investigation-2026-11-09.md) for evidence, remaining phone-side steps and final browser/build results. Physical SMS delivery remains unverified.

## Capstone integration preparation ? 2026-11-08

Added a disabled Twilio adapter with explicit operator/recipient gates and no-send preflight, separate device-authenticated HTTPS routes/client for the existing simulated authority, encrypted atomic QR retry responses, strict HTTPS-origin validation, receive-only serial commissioning and calibration tools, and an uncompiled sensor-only ESP32 firmware candidate. Source checkpoint and private database backup were made before the changes. Existing data/keys are preserved; no real SMS, serial opening, flashing or actuation was performed. The source checkpoint hash, activation templates, exact commands, physical blockers and fallback demonstration are in the [prototype report](../prototype-integration.md).

Actual [serial inventory](../prototype/evidence/serial-inventory.json) reported no ports, and [SMS preflight](../prototype/evidence/sms-preflight.json) reported all activation conditions false. [Firmware evidence](../prototype/evidence/firmware-tools.json) records unavailable Arduino CLI and unexecuted compilation/flashing. The normal four local services remain healthy. No HTTPS host or real phone connectivity was provisioned.

Executed: both frontend builds passed; resident/API/prototype tests passed (21 tests, 151 assertions); local API tests passed (38 tests, 338 assertions); Python gateway/commissioning tests passed (34); kiosk unit tests passed (62); resident integration passed (2); mock gateway integration passed (1); legacy central integration passed (3); production restriction checks passed (5); targeted PHP formatting passed. The resident integration regenerated responsive screenshots and verified OTP/QR linking, simulated deposit, pending/confirmed balance, idempotency, number changes and safe recovery. New provider/client tests use HTTP fakes; serial/calibration tests use synthetic fixtures. These results are not physical evidence or real rewards.

## Mobile OTP authentication — 2026-11-08

Implemented mobile registration/sign-in, Philippine E.164 normalization, session-bound six-digit challenges, five-minute expiry, five-attempt lockout, resend replacement/cooldown, persistent phone/IP/actor budgets, legacy-account migration limits, and restricted encrypted mock delivery. General email/password authentication routes are removed; explicit legacy migration requires the existing password and successful mobile verification. Profile number changes require current-number reauthentication followed by verification of the new number. All identities and ledger records retain their IDs.

The normal private resident database received a consistent SQLite backup before the additive migration. The migration ran twice successfully without reseeding. Server configuration explicitly selects mock SMS and disables real delivery. No real message was sent and no provider credentials were supplied.

Executed successfully for this change:

| Check | Result |
| --- | --- |
| Both frontend TypeScript/Vite builds | Passed |
| Resident API and OTP security suite | 16 tests, 124 assertions passed |
| Existing local API suite | 38 tests, 338 assertions passed |
| Kiosk unit suite | 62 tests passed |
| Resident browser integration | 2 tests passed |
| Legacy central synchronization browser integration | 3 tests passed |
| PHP formatting | Passed |

The security tests cover normalization, malformed numbers, protected code storage, expiry, wrong attempts, replay, session binding, replacement, cooldown, phone/IP/account budgets, duplicate and unknown accounts, preserved legacy IDs, repeatable migration with unchanged transaction receipts, number changes, disabled delivery, production mock denial, and mocked provider acceptance/rejection. Existing API tests retain ownership, suspension/admission boundaries, pending points, transaction idempotency and route isolation checks. The browser integration verifies CSRF rejection, HttpOnly/Strict cookies, sign-in from a kiosk QR while signed out, safe simulated deposit/recovery, pending-to-confirmed points without duplicate credit, wrong-code rejection, logout, profile retrieval, denied unauthenticated number change, and the two-step number-change UI with unchanged balance.

Verified the normal `/register` and `/login` pages at port 5174: mobile fields visible, zero email inputs in the general forms. Mock-code and machine API paths return 404 through the resident frontend. All four normal services remained healthy on the unchanged loopback ports. Fictional accounts remain confined to isolated verification databases. Responsive OTP screenshots were captured at 390, 768 and 1440 pixels, and the mobile OTP screen was visually inspected. See [mobile OTP](screenshots/otp-390.png) and [local mobile registration](screenshots/mobile-register-local.png).

Earlier browser attempts exposed outdated email assertions, a cooldown assumption and a logout-navigation race in the tests. These were corrected; the final integration run passed. No application authentication protection was bypassed. The isolated test clock helper adjusts only its private fixture database and is not an application endpoint.

See [mobile setup and migration](../deployment/mobile-authentication.md). A reviewed real SMS provider/gateway, credentials, sender registration, real delivery validation, recovery policy and production authority deployment remain outstanding. Provider transport tests use HTTP fakes, not a real provider. Hardware and reward redemption remain disabled as before.

## Local backend repair — 2026-11-08

Root causes: `apps/central-api/.env` was absent and no account API was listening on port 8002. In addition, the shared Laravel base path made `artisan serve` choose the local API public directory. The central bootstrap now explicitly selects `apps/central-api/public`.

Created the missing local environment from its example, generated its previously absent APP_KEY, retained the exact loopback Origin and session/CSRF protections, and initialized a new database at `C:/Users/Charles/AppData/Local/SmartCycle/resident/resident.sqlite`, outside XAMPP. Verified all six SQLite tables (including sqlite_sequence), zero resident accounts, PHP 8.5.12, PDO SQLite and existing dependencies. No existing database or key was replaced.

Actual browser verification at `http://127.0.0.1:5174/register` found the registration form and no unavailable-service alert. The independent kiosk on 5173 displayed its start control. Resident requests to machine paths returned 404. Both APIs responded successfully on 8002 and 8000. See [repaired registration screenshot](screenshots/registration-repaired.png).

Executed after repair: both frontend builds passed; resident API tests passed (5 tests, 61 assertions); kiosk session regressions passed (9 tests across three resolutions); resident integration passed (2 tests), including newly added invalid-password rejection, successful login after logout, and authenticated profile retrieval. The integration runner now exercises `artisan serve` itself so the public-directory regression is covered. PHP formatting and launcher JavaScript syntax checks passed. Gateway and legacy central integration were not rerun for this repair because their implementation was unchanged.

`node scripts/dev-local.mjs` starts missing services and verifies their endpoints. A second invocation successfully reused all four running services without duplicates. Ctrl+C stops only the launcher's own process trees; existing services are preserved. The requested services were left running after verification, but terminal/session lifetime may require restarting this command. No public hosting, hardware activation, Windows task, or firewall changes were made.

The sandbox restricted Windows process-tree cleanup after the successful browser assertions. The isolated test runner and its remaining child services were explicitly stopped with approved access. Cleanup now has a bounded timeout and reports failures instead of silently retaining processes. The normal four development services were rechecked afterward and remained healthy.

Verified in the Windows development workspace on 2026-11-08. These checks use isolated simulated services and do not certify a physical machine or production deployment.

## Scope and results

| Check | Result |
| --- | --- |
| Independent kiosk and resident TypeScript/Vite builds | Passed |
| Kiosk unit tests | 62 passed |
| Existing Laravel local API | 38 tests, 338 assertions passed |
| Resident API security and ledger tests | 5 tests, 61 assertions passed |
| Targeted PHP formatting checks | Passed |
| Python gateway tests | 30 passed |
| Gateway browser integration | 1 passed |
| Existing central synchronization browser integration | 3 passed |
| Resident browser integration | 2 passed |
| Production kiosk restrictions | 5 passed |
| Updated kiosk identity/session browser regression | 9 passed across three resolutions |

The earlier full kiosk browser run recorded six failures from assertions for removed preview controls and old labels. The corrected session spec was rerun independently and all nine cases passed. This is not a claim of a fresh, single full-suite pass after those assertion changes.

Resident integration covers registration, session cookies, CSRF rejection, development approval, single-use QR linking, locally validated simulated deposit, reload recovery, pending-to-confirmed synchronization, duplicate synchronization without duplicate credit, empty rewards, logout, and absence of public machine routes. PHP tests cover ownership isolation, token expiry/replay, immutable submissions, authorization, throttling and fail-closed development settings.

Screenshots were generated at mobile, tablet and desktop widths. Landing and dashboard screenshots were visually inspected; browser checks also verify layout bounds. See [mobile landing](screenshots/landing-390.png), [desktop landing](screenshots/landing-1440.png), [mobile dashboard](screenshots/dashboard-390.png), and [desktop dashboard](screenshots/dashboard-1366.png). Other account screens are retained in the same directory.

The resident bundle was checked for machine API paths and hardware controls. The kiosk idle carousel operates without a healthy local API; its start action is plain text. Public landing copy contains no demonstration or testing messaging. Explicitly enabled simulation/account-ledger screens retain development disclosures so fictional receipts cannot be mistaken for redeemable rewards.

## Preserved and unfinished work

The existing kiosk state machine, authenticated local API, operational SQLite, Python mock gateway, ESP32 proposal, outbox, mock authority and production safety restrictions are retained. Account services use a separate route table and private development database, reusing the installed Laravel runtime and existing synchronization contracts.

Not verified or implemented as production integration: real resident identity verification and recovery, outbound remote central transport, production transactional ledger and reconciliation, reward inventory/debit/redemption rules, physical sensors/serial/motors, public HTTPS hosting, firewall bindings, Windows startup installation, reboot/power-loss behavior on hardware, and real phone-to-host QR access. The default loopback development QR profile is for browsers on the workstation. Production account services and redemption fail closed.

Deployment examples and the source-access deny rule were added; no public site, Windows service, scheduled task, or firewall configuration was installed. Follow [setup and deployment](../deployment/resident-portal.md) and [architecture](../architecture/resident-portal.md) for the remaining boundaries and migration requirements.
