# SmartCycle Project Context

Analysis date: November 28, 2026 (Asia/Manila).

Implementation update: the subsequent remediation removes automatic USB passage-to-deposit promotion. See [current deposit policy](docs/architecture/deposit-verification.md), [hardware configuration](docs/hardware/selected-components-and-servos.md), and `SMARTCYCLE_FIX_REPORT.md` for current implementation and verification. `SMARTCYCLE_SYSTEM_AUDIT.md` preserves the original audit evidence.

## 1. Scope and evidence

This is a static analysis of the current working tree, including existing uncommitted changes. It covers the application source, manifests, database migrations and SQL definitions, contracts, firmware candidates, deployment configuration, scripts, tests and project reports. Existing files were not edited. This document is the sole new artifact.

No services, migrations, automated tests, SMS requests, serial connections, firmware uploads or deployments were executed for this analysis. Private environment values, account records and credentials were not needed or reproduced. Schema descriptions reflect source definitions, not a live database inspection. Test files demonstrate intended coverage; historical test reports do not establish that the current working tree passes.

The repository contains successive development phases. Older README and architecture passages describe the portal, serial transport and hosting as future work; newer source implements parts of them. Current code takes precedence below. Availability still depends on private configuration and external setup, which this review does not certify.

## 2. Purpose and objectives

E.CO SmartCycle is a community recycling kiosk and resident account platform, with Barangay Cembo branding. Its intended purpose is to encourage bottle recycling through a touchscreen workflow, resident identification, accountable deposit records and Eco-Points.

The main objectives are to:

- Guide residents through registration, account verification, machine pairing and recycling using English and Filipino interfaces.
- Observe bottle presence and weight, validate processing steps, and distinguish observations from confirmed outcomes.
- Preserve local operations during browser interruptions and central-service outages.
- Link deposits to the correct resident and prevent duplicate transactions or duplicate point credit.
- Separate proposed points, authoritative confirmations and future reward redemption.
- Give administrators account/device oversight, transaction reporting and audit visibility.
- Prepare a physical prototype without treating UI animation or software fixtures as hardware evidence.

The repository is a multi-service capstone/prototype implementation. It contains a substantial software demonstration and sensor integration foundation; complete autonomous bottle recognition, verified mechanical acceptance and redeemable rewards are not established.

## 3. Repository and technology stack

| Area | Location | Technologies and responsibilities |
| --- | --- | --- |
| Kiosk | `apps/kiosk` | React 19, TypeScript 6, Vite 8; touch UI, session and bottle state presentation, API clients and hardware adapters |
| Resident Portal | `apps/resident-portal` | Separate React/TypeScript/Vite application; authentication, account dashboard, QR claims, profile and history |
| Local machine API | `apps/local-api` | PHP 8.3+, Laravel 13, SQLite; device authentication, operational state machine, persistence and synchronization |
| Central/resident API | `apps/central-api` | Separate Laravel bootstrap, route table, environment and storage; reuses local API Composer runtime and shared PHP services; SQLite through PDO |
| Admin console | `apps/central-api/admin` | HTML, CSS and JavaScript served by the central API; no independent React build |
| Mock gateway | `apps/hardware-gateway` | Python 3.11+, standard-library service/protocol code, durable gateway state; pytest and optional pySerial tooling |
| USB bridge | `apps/serial-bridge` | Node.js ES modules, `serialport` 13, built-in Node SQLite; board communication, diagnostics, calibration and observation journal |
| Firmware | `firmware/esp32-usb`, `firmware/esp32-commissioning` | Arduino C/C++ for ESP32; USB JSON observations and separate commissioning telemetry candidate |
| Shared contracts | `packages/contracts` | TypeScript types and versioned JSON schemas for local, resident, central and hardware interfaces |
| Delivery tooling | `scripts`, `deployment`, `render.yaml` | Node launchers, PowerShell, shell, Python backup tooling, Docker/Apache, Nginx and service templates |

Kiosk dependencies include Motion, Lucide icons and QR generation. Tailwind 4 tooling and custom CSS/design tokens support presentation. Verification tooling includes Vitest, Testing Library, Playwright, PHPUnit, pytest, Node's test runner, ESLint and Laravel Pint. Dependency versions here describe repository manifests, not externally checked latest releases.

Root npm workspaces contain kiosk, portal and contracts. The USB bridge uses root dependencies; Python and PHP have separate dependency management. Although the repository resides under XAMPP's `htdocs`, the documented application runs through dedicated services rather than XAMPP's `/SmartCycle` URL. The local API requires a newer PHP runtime than some XAMPP installations supply. The USB bridge's SQLite API requires an appropriate modern Node runtime; its README specifies Node 24.

## 4. Features and functionality

### Kiosk

- Idle/attract presentation with bilingual promotional slides and touch-to-start behavior.
- Guided demo at the root entry and a separate operational `/official/` entry; hardware selection also affects entry behavior.
- Touch keyboard/keypad, masked registration passwords, form validation and account registration through OTP services.
- Bottle-first inspection and expiring phone QR pairing, alongside historical identification/demo flows.
- Resident session activation, points display, transaction summary, cancellation and inactivity cleanup.
- Bottle detection, inspection, eligibility, rejection/removal, gate-progress, deposit and recovery states.
- Service health, connectivity, pending synchronization and hardware diagnostics presentation.
- Development-only simulated events and adapters, with production/configuration restrictions.
- USB diagnostics that hide stale/disconnected readings and expose a reduced, sanitized status view.

### Resident Portal and account service

- Philippine mobile-number registration with password confirmation and OTP number verification.
- Mobile number/password login; optional persistent Remember Me authentication.
- OTP-based password enrollment/recovery and mobile-number change/migration paths.
- Explicit account approval separate from number verification; suspended accounts are restricted.
- Expiring kiosk QR claim with ownership checks, followed by machine-side activation.
- Resident dashboard, confirmed balance, transaction history/detail and profile editing.
- Logout and server-side authentication revocation.
- Reward-oriented screens and a redemption endpoint exist, but usable reward fulfillment is not implemented.

Normal current login uses a password, not OTP-only login. Older OTP-login workflow descriptions are historical. Registration verification does not automatically authenticate the resident or approve recycling access.

### Administration

- Operator-created administrator accounts; no default credentials.
- Totals and recent recycling activity, searchable/paginated residents and transactions.
- Resident approval/suspension and device enable/disable controls.
- Audited access changes requiring a reason; central links are canceled when relevant access is revoked.
- CSV transaction export and audit-log inspection. The documented export includes all transactions rather than only the displayed search.
- A current maintenance endpoint exposes hardware diagnostics under additional loopback restrictions.

Administration does not physically stop a mechanism or implement reward redemption. Current middleware supports explicitly enabled hosted administration on a canonical HTTPS origin; the older admin guide's blanket loopback-only description is incomplete.

### Hardware and integrations

- A Python mock gateway provides authenticated local transport, commands, events, heartbeat handling and recovery behavior.
- A separate Windows-oriented Node USB bridge communicates with ESP32 using `smartcycle-usb-1` at 115200 baud.
- Sensor support targets IR presence, HX711/load-cell raw measurements and HC-SR04 ultrasonic distance.
- Bench captures, calibration fitting, weight setup and serial inventory tools exist.
- TextBee, Twilio, mock SMS and related diagnostics/services exist; activation and testing differ by provider/configuration. Current password-authentication documentation requires real TextBee for ordinary OTP requests outside automated tests.
- Local resident-database and outbound authenticated HTTPS authority adapters support QR and ledger integration.
- Cloudflare/ngrok entry tooling and Render hosting artifacts exist. Their presence is not proof of a running public deployment or successful phone/SMS test.

## 5. Architecture and trust boundaries

```mermaid
flowchart LR
    K[React kiosk] --> P[Local server proxy]
    P --> L[Laravel Local API]
    L --> O[(Operational SQLite)]
    W[Trusted gateway watcher] --> L
    W --> G[Python mock gateway OR Node USB bridge]
    G --> J[(Gateway journal)]
    G --> E[Mock transport OR ESP32 observations]
    L --> C[Authority adapter and sync worker]
    C --> A[Resident authority: local access or HTTPS device API]
    R[Resident Portal] --> A
    D[Admin console] --> A
    A --> S[(Resident SQLite ledger)]
    A --> M[Configured SMS provider]
```

React displays committed API snapshots. The Local API owns machine-session state, event validation and transaction proposals. The gateway owns transport concerns; it does not own resident identities or the points ledger. The resident authority owns accounts, QR claims and central transaction outcomes. Local operational data and the resident ledger are deliberately separate.

Typical development ports are kiosk 5173, resident portal 5174, local API 8000 and resident API 8002. `scripts/dev-local.mjs` coordinates the four services and reuses healthy instances. Gateway, watcher and synchronization work are separate opt-ins or launcher-specific tasks; starting a frontend alone does not supply its API.

The kiosk's trusted server proxy attaches machine credentials. The resident browser uses session cookies and CSRF protection. The optional `/device-api` is a separate bearer/device-ID boundary and rejects browser Origin/cookie requests. The public resident entry must not expose machine event routes or private repository content.

The central service is logically separate but shares Laravel dependencies and PHP service implementations with the local application. It is not an independently packaged backend with its own complete Composer runtime. SQLite remains the implemented database; references to a future MySQL/cloud architecture are plans.

## 6. Database structure

### Local operational SQLite

Defined by `apps/local-api/database/migrations`:

| Table | Main contents and relationships |
| --- | --- |
| `devices` | UUID, name, unique credential digest, enabled flag and timestamps |
| `kiosk_sessions` | Device, resident reference, lifecycle status, active operation and completion time; unique nullable active-device reference limits concurrent active ownership |
| `bottle_submissions` | Per-session operation state, gate/eligibility state, confirmation flags, connection/failure, recovery correlation, event sequence and deadlines |
| `operation_events` | Event UUID, submission, sequence, payload/hash and occurrence time; submission/sequence pair is unique |
| `sensor_measurements` | Submission, unique source event, grams/unit and JSON measurement/evidence data |
| `local_transactions` | One transaction per submission, measurement and unique deposit event; proposed/confirmed points, rate label, sync status/error and central receipt |
| `sync_outbox` | One durable payload per transaction, attempts/status, next attempt, lease token/expiry, error and frozen-payload flag |
| `api_requests` | Device-scoped idempotency key, request fingerprint and stored successful response/status |
| `gateway_links` | Per-device journal identity, consumed cursor, connection/error and last-seen metadata |
| `gateway_commands` | Correlated device/submission command payload and outcome |
| `gateway_receipts` | Unique message ID, device/cursor, operation, payload/hash and handling status |
| `central_connectivity` | Per-device authority reachability/error and last check |

Core relationship: device -> sessions -> submissions -> events/measurements -> transaction -> outbox. Laravel migrations declare foreign keys and restrictive deletion for operational records. Unique event, submission, receipt and idempotency constraints support duplicate prevention.

### Resident/central SQLite

Defined by `schema.sql`, `mobile-schema.sql`, `admin-schema.sql` and `textbee-schema.sql`:

| Table | Purpose |
| --- | --- |
| `residents` | UUID, name, unique email, password hash, approval status, creation time, mobile and verification time; partial unique mobile index |
| `devices` | Authority-side machine IDs, unique token digests and enabled state |
| `links` | Device/session-bound QR token digest, resident, claim status, expiry, activation and admission window |
| `transactions` | Resident/device/session, unique operation/event, immutable fingerprint, measured grams, occurrence time, status, points and receipt |
| `audit` | Actor, action, subject and timestamp |
| `device_link_requests` | Composite device/request key and saved response for retry-safe QR creation |
| `otp_challenges` | Purpose, phone, actor/target, browser binding, IP hash, code hash, expiry, attempts and state |
| `otp_mailbox` | Development/test challenge payload storage; must remain private |
| `resident_passwords` | Explicit password enrollment marker per resident |
| `registration_passwords` | Temporary password hash bound to an OTP challenge |
| `resident_auth` | Revocable authentication selector, resident, optional secret digest and absolute expiry |
| `administrators` | Unique email, password hash, enabled state and creation time |
| `textbee_attempts` | Delivery reference/time/outcome, HTTP status and provider batch ID; excludes message/code/credential contents |

Indexes support resident history, QR sessions, OTP budgets and authentication lookup. A partial unique index permits only one active link per session. Central SQL uses identifier columns and application checks rather than the same comprehensive declared foreign-key graph as local migrations. WAL and full synchronous mode are requested in the central schema.

### Transport persistence

The Node bridge has its own SQLite `meta`, ordered `events` and deduplicated `commands` tables, with WAL/full synchronous settings. Python gateway persistence and an exclusive journal lease support restart recovery and single-process ownership. These journals are transport evidence/state, not resident points ledgers. Session/cache files and backup artifacts are additional operational storage, not business tables.

## 7. Workflows

### Account and pairing

1. Register using mobile number, password and confirmation; request and verify an OTP.
2. New account remains pending until approved. Sign in separately using mobile/password.
3. Start the operational kiosk flow and inspect a bottle; request the session QR at the appropriate stage.
4. Scan with the phone, authenticate if needed, and explicitly claim the expiring link.
5. Machine polling activates the link for the matching device/session/resident. Reuse, expiry, suspension and ownership mismatches are rejected.
6. Finish/cancel or expire the kiosk session; clear displayed identity and sensitive form state while retaining committed operational records.

Documented development defaults include a 120-second QR lifetime, ten-minute admission window, and 120-second kiosk inactivity timeout with a 15-second warning. Actual behavior depends on current configuration and flow.

### Standard bottle state machine

`WAITING -> DETECTED -> INSPECTING -> ELIGIBLE -> GATE_OPERATING -> DEPOSIT_CONFIRMED`

Rejection leads to removal confirmation and safe recovery. Faults, disconnection or deadlines lead to `ERROR`. Command acknowledgment, gate-open evidence and deposit confirmation are distinct. Reset requires matching recovery correlation and confirmed safe conditions; unresolved processing prevents an ordinary clean finish. A later reset failure does not erase an already committed deposit.

### USB observation and optional manual passage

Default sensor mode produces presence, calibrated measurement and passage observations. Reviewed calibration and current QR admission are checked independently by the backend. Neither IR/weight nor ultrasonic passage identifies PET or proves a safe gate cycle.

**Remediated behavior:** `passage_observed` remains an observation with no physical confirmation, reward transaction or points outbox entry. Manual mode allows clearance-checked continuation/completion only. New USB transaction claims are rejected centrally pending commissioned evidence/review policy, regardless of configured rate. Existing immutable receipts remain replayable without repricing or rewriting historical balances.

The original audited exception is documented in `SMARTCYCLE_SYSTEM_AUDIT.md` as historical evidence. No physical test establishes PET identity, collection or gate safety.

### Transaction and synchronization

The validated deposit event, operation updates, transaction and outbox are committed through transactional service paths. Points are proposed using configured rules; an absent demonstration rate is not replaced with an invented conversion. The sync worker leases pending work, freezes submitted payloads, contacts the configured authority, validates receipts and records confirmation/rejection. Retryable outages preserve pending work; terminal/exhausted failures become blocked.

The authority checks device/session/resident ownership, unique operation/event identifiers and payload fingerprint. An identical retry returns the existing receipt; changed content conflicts. Confirmed resident balance derives from ledger outcomes rather than a browser-maintained counter. Rewards/redemptions remain unavailable.

## 8. Implemented algorithms

| Algorithm | Implementation and significance |
| --- | --- |
| Finite-state validation | Backend switch/guards constrain event transitions, ownership, deadlines and recovery; frontend controllers represent workflow for display |
| Ordered event processing | Operation sequence, event ID, timestamps, journal identity/cursor and hashes reject stale, conflicting or repeated input |
| Request idempotency | SHA-256 fingerprint of method/path/body plus device/key; saved response replays identical successful writes and rejects changed requests |
| Atomic outbox | Database transactions couple successful deposit persistence to queued synchronization |
| Lease-based synchronization | Lease token/expiry avoids competing workers finalizing the same attempt; immutable payload and receipts support retries |
| Exponential backoff | Sync delay is `min(configured maximum, 5 * 2^min(10, max(0, attempts-1)))`, subject to retryability and maximum attempts |
| Weight calibration | Unloaded mean supplies tare; multi-mass fitter estimates counts/gram as `sum(mass * (rawMean-tare)) / sum(mass^2)`; independent holdouts and spread/error tolerance validate candidate fit |
| Calibrated conversion | `grams = (rawMean - tareRaw) / countsPerGram`; signed slopes supported, missing/saturated values rejected |
| Stable-weight window | Up to 24 samples within 1800 ms; at least 8 over 750 ms, no intersample gap over 250 ms; spread and approved mass range checked |
| Simpler bench fit | Separate diagnostic helper derives slope from unloaded/known-load means and rejects weak/unstable response; does not replace reviewed multi-mass calibration |
| Presence/passage filtering | Debounce/consecutive observations and separate blocked/clear thresholds reduce noise; passage timing faults inhibit processing |
| Strict protocol framing | Newline UTF-8 JSON framing, bounded size/depth, exact fields, duplicate/unsafe-key rejection, numeric bounds, boot/sequence/uptime and partial-frame timeout checks |
| Credential and QR handling | Random secrets, cryptographic digests, constant-time comparisons, expirations and atomic single-use/rotation behavior |
| Points calculation | Configured integer per-bottle policies; no implemented AI material classification or weight-to-reward scientific model |

The ESP32 sample configuration targets IR GPIO25, HX711 GPIO32/33 and ultrasonic GPIO27/35, with a required echo voltage interface. GPIO26 is intentionally not driven in the USB candidate. Wiring review and optional audio gates remain separate from software correctness.

## 9. Security mechanisms

- Machine bearer credentials are stored as SHA-256 digests and checked against enabled device records. Trusted proxies/servers hold secrets rather than frontend bundles.
- Device ownership is enforced when reading/writing sessions, operations and transactions.
- Resident browser routes use Laravel web sessions, CSRF, exact Origin checks on writes, JSON requirements and route throttling.
- Password policy uses a minimum 12 characters, local weak-password checks and optional padded Pwned Passwords range lookup. Argon2id is preferred where available; bcrypt fallback enforces its byte limit.
- Mobile/password login limits attempts and returns generic credential failures. Number verification and account approval are separate controls.
- OTP challenges use hashed codes, browser binding, purpose/target checks, five-minute expiry, attempt limits and number/IP/account delivery budgets.
- Remember Me uses a random selector/secret in encrypted Secure/HttpOnly/SameSite cookie handling, server-side secret digest, absolute lifetime and atomic rotation. Password recovery revokes authentication records.
- QR tokens are random, expiring, hashed in storage and single-use, with resident/device/session/admission checks.
- Remote machine API rejects browser cookies/Origin and limits body size; public resident entry uses explicit routes rather than exposing the local machine API.
- Admin authorization is a separate role with limited session lifetime, login throttling, CSRF/origin checks, audit records and restricted hosting opt-in. Admin responses add CSP, anti-framing and other defensive headers.
- Idempotency, uniqueness, transaction locks and immutable fingerprints protect record integrity and duplicate credit.
- Gateway access is separately authenticated and local; journal ownership and fault handling constrain concurrency/restart behavior.
- Diagnostics filter private transport details; resident responses use private/no-store caching and no-referrer headers.
- Deployment examples keep private data outside public assets and use HTTPS/Secure cookies. Configuration gates control simulation, SMS, remote device access, hosting and hardware behavior.

These are implemented controls, not a penetration-test conclusion. A trusted software component can still misclassify weak sensor evidence, particularly under manual-passage policy; cryptographic request authentication does not improve the physical meaning of an observation.

## 10. Testing and operations

The repository contains kiosk unit/component tests; Laravel local feature tests for transactions, restart recovery, central sync and gateway/serial integration; central API tests for accounts, passwords, OTP, admin, SMS and prototype boundaries; Python gateway tests; serial framing/calibration tests; and Playwright suites for kiosk, resident, production, central and gateway workflows.

Launch/test scripts generate isolated environments for many integration cases. Synthetic board fixtures and mocked provider responses test software behavior, not physical sensors or actual SMS delivery. Historical reports record successful suites, but they precede some current uncommitted edits. No current pass counts are asserted here.

Operational artifacts include combined development/hardware launchers, tunnel/public-entry controls, SQLite backup helpers, kiosk launch and maintenance assets, Nginx/FastCGI examples, a Linux gateway service example and Render Docker/Apache deployment. `render.yaml` requests persistent storage for resident SQLite and explicit secret provisioning. Automatic deployment is disabled in that configuration. No deployment status or current provider account state was checked.

## 11. Current limitations and risks

1. **Physical evidence is incomplete.** IR, mass and one ultrasonic path sensor do not identify PET, determine direction reliably or independently prove collection deposit. Firmware candidates and software events are not commissioning evidence.
2. **Real deposit policy is uncommissioned.** Manual passage is observation-only. Independent collection/material evidence or an approved review workflow is required before real credit can be enabled; historical records need explicit provenance review rather than silent balance changes.
3. **Mechanical safety is unverified.** Servo actuation, independent gate position, emergency stop, jam/full-bin behavior, watchdogs, power loss and complete safe reset need physical implementation/validation. The USB candidate deliberately avoids servo driving.
4. **No approved universal rewards policy is embedded.** Points depend on configured per-bottle rules. Reward inventory, redemption debit, fulfillment and usable catalog are absent.
5. **SMS success is configuration- and provider-dependent.** TextBee/Twilio code and diagnostics do not prove delivery. Older reports record a TextBee Android failure; current delivery must be established separately.
6. **Hosting artifacts are not hosting verification.** Phone access requires an appropriate public HTTPS origin, correct cookie/proxy behavior and actual device testing. Loopback URLs only address the device opening them.
7. **SQLite and file state constrain scaling.** Separate local/central stores, file sessions/cache, serialized writers and a single-device transport owner suit a prototype. Multi-instance hosting needs coordinated storage/session/cache design and tested concurrency.
8. **Central packaging is coupled to the local application.** Reused vendor/runtime and shared services simplify development but complicate independent release/versioning.
9. **Transport authentication is not complete physical attestation.** A trusted bridge and valid machine token cannot prove material identity or correct sensing. Full actuator firmware needs reviewed interlocks, durable command handling and recovery evidence.
10. **Documentation has drifted.** Phase reports, README, admin guide and USB notes contain superseded claims. Current hosted-admin, password and manual-passage behavior must be considered when using older instructions.
11. **Working-tree verification remains outstanding.** Numerous application/test files already had uncommitted changes before this analysis. This document describes that state without altering it or certifying regression results.
12. **Identity assurance is bounded.** OTP proves access to a number under the configured delivery flow; it does not independently establish residency or real-world identity. Administrative approval remains a separate responsibility.
13. **Recovery and retention need operational governance.** Backups, restore drills, disk capacity, journal/outbox growth, private SMS test storage, credential rotation and account-data retention need deployment-specific procedures.

## 12. Source map for future work

- Entry points and dependencies: `package.json`, `apps/kiosk/package.json`, `apps/resident-portal/package.json`, `apps/local-api/composer.json`, `apps/hardware-gateway/pyproject.toml`.
- Machine rules: `apps/local-api/app/Services/KioskOperations.php`, `DemoPoints.php`, `SerialEvidence.php`, `GatewayBridge.php`, `CentralSyncWorker.php`, and `apps/local-api/routes/api.php`.
- Account/ledger rules: `ResidentAuthority.php`, `ResidentOtp.php`, `ResidentPasswords.php`, `ResidentController.php`, central route tables and SQL schemas.
- Access boundaries: `apps/local-api/app/Http/Middleware`, `apps/kiosk/vite.config.ts`, resident entry scripts and central bootstrap.
- Hardware math/protocol: `apps/serial-bridge/src/protocol.mjs`, `calibrate.mjs`, `weight.mjs`, `gateway.mjs`, Python gateway sources and firmware directories.
- Current UI flows: kiosk `App.tsx`, `screens`, `session`, `hardware`; portal `main.tsx` and `MobileAuth.tsx`; central admin assets/controller.
- Background and setup: `docs/system-workflow.md`, `docs/deployment/password-authentication.md`, `docs/hardware/usb-serial-integration.md`, `docs/hardware/live-sensor-commissioning.md`, approved-flow reports and deployment files. Read these with the source-versus-history distinctions above.
