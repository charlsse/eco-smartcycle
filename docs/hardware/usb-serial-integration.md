# ESP32 USB integration: setup, protocol, tests and physical verification

Current policy: USB passages are observations only, with no confirmed deposits or points. See [deposit verification](../architecture/deposit-verification.md) and [selected components and disabled two-servo foundation](selected-components-and-servos.md). Manual mode supports clearance-checked continuation, not acceptance.

## Current result and stage boundaries

Current follow-up: physical COM5 JSON communication and hello handshake have
passed with wiring review disabled. Live GPIOs and individual sensors remain
unverified. Follow [live sensor commissioning](live-sensor-commissioning.md) for
the wiring gate, fresh RAW capture, calibration and kiosk activation. The earlier
implementation snapshot below predates the physical communication test.

The project now has an opt-in Windows-compatible Node USB Serial bridge and ESP32 firmware, connected to the existing Laravel gateway journal and kiosk UI. The firmware was compiled for **ESP32 Dev Module / Arduino-ESP32 3.3.12**, using **ArduinoJson 7.3.2**. It was not uploaded and COM5 was not opened. Port enumeration alone found a Silicon Labs CP210x adapter at COM5, USB serial `0001`, VID `10C4`, PID `EA60`; confirm its physical identity before use. COM3/COM4 are Bluetooth entries and are not automatically selected.

| Phase | Implemented software | Remaining physical/program verification |
| --- | --- | --- |
| 1. Connection/diagnostics | 115200-baud NDJSON, explicit COM/USB identity selection, live raw readings, heartbeat/reconnect status, private loopback API | Flash sensor firmware after wiring review; verify actual sensor voltage levels, polarity, timing and USB behavior |
| 2. Kiosk stages | IR -> DETECTED; stable calibrated HX711 -> INSPECTING; clear/blocked/clear ultrasonic -> passage observation; bounded buzzer feedback | Actual calibration, stability tolerance, clear/blocked thresholds and passage duration must be measured |
| 3. Resident linkage | Existing phone QR workflow works during USB inspection; Central API verifies active resident/session admission and renews a short bridge lease | Test with an approved physical bench setup and the existing HTTPS phone portal |
| 4. Persistence/points | Sensor observations persist through existing gateway_receipts, operation_events and sensor_measurements. Existing verified-deposit transaction/outbox/Resident Portal path is preserved and regression tested | **Physical transaction completion and rewards remain disabled.** Material approval, gate/acceptance evidence and the approved points policy are not established by the listed sensors |
| 5. Servo | Hard disabled in firmware, Node and backend; no GPIO26 output, servo library, movement command or configurable bypass | External power supply, grounding, mechanical travel/clearance, gate-position feedback, recovery feedback and operator approval |

An ultrasonic echo transition means an object crossed the configured drop path. It is not PET identification, gate-position feedback, a bin-full measurement, or a transaction receipt. IR and mass do not establish PET either. The implementation does not invent `validation_accepted`, `gate_open_confirmed`, `deposit_confirmed`, or `reset_complete` from these sensors. It therefore does not award physical Eco-Points prematurely. This is a working sensor integration, not a physically commissioned recycling machine.

## Architecture and ownership

```mermaid
flowchart LR
  ESP[ESP32 sensors / buzzer] <-->|USB NDJSON 115200| Node[Private Node serial bridge]
  Node -->|Existing /v1/events journal| Laravel[Local API GatewayBridge / KioskOperations]
  Laravel -->|Existing authenticated snapshots| Kiosk[Kiosk UI]
  Laravel <-->|Existing device-authorized QR lease| Central[Central API]
  Central --> Portal[Resident Portal]
  Laravel -. verified deposit only; locked for USB commissioning .-> Outbox[Existing transaction / sync outbox]
  Outbox -. existing authenticated idempotent flow .-> Central
```

The ESP32 has no Wi-Fi client, URLs, resident identifiers, credentials or points calculation. Node has no resident database or transaction endpoint. Laravel binds the operation ID; frames cannot select a resident or create a session. Only observation events enter the existing GatewayBridge; existing transaction identifiers, server session ownership, operation ordering, command correlation and central receipt validation remain authoritative.

The Node service implements the existing private `/v1/status`, `/v1/events?after=N`, `/v1/commands` gateway interfaces. It binds exclusively to `127.0.0.1`, requires the private gateway bearer credential, rejects Origin headers and unexpected Host headers, bounds request bodies/timeouts, and exposes no mock-injection route. Browser traffic goes through the existing kiosk server proxy and device credential. `/api/v1/readiness` adds a sanitized `hardware` status; it does not return token files, journal paths or resident details.

The existing Python mock gateway and direct mock mode remain available. Do not run both gateway implementations against one Laravel device/port, or change event ownership during an unresolved operation.

## Dependencies and firmware

- Node.js **24.x** for the serial bridge's built-in `node:sqlite`; this machine uses 24.15.0. Other project apps retain their existing engine declaration.
- Existing root dependency `serialport` **13.0.0** is reused. `npm.cmd ci` installs locked project dependencies on a new machine; no second serial library or transaction framework was added.
- Existing project PHP runtime `.tools/php/php.exe` (8.5.12 here), not XAMPP's PHP 8.2.
- Arduino IDE/CLI, Espressif ESP32 core **3.x**, ArduinoJson **7.x**. Actual compile used core 3.3.12 and ArduinoJson 7.3.2.

Firmware source: `firmware/esp32-usb/esp32-usb.ino`. Copy `board_config.example.h` to `board_config.h`. The provided pin map is IR25, HX711 DT32/SCK33, HC-SR04 TRIG27/ECHO35 through the specified divider, passive buzzer14. GPIO26 is deliberately never configured or pulsed. `WIRING_REVIEWED=false` initially emits unavailable/null readings without configuring sensor pins. After checking the actual board/wiring and keeping the servo disconnected, set the review flag and verify IR_ACTIVE_LEVEL. Local `board_config.h` files are ignored by version control.

Compile without upload:

```powershell
arduino-cli compile --fqbn esp32:esp32:esp32 --libraries .tools/arduino-libraries --build-path .tools/esp32-usb-build firmware/esp32-usb
```

Or select **ESP32 Dev Module** and ArduinoJson 7 in Arduino IDE and Verify. The source was actually compiled here: 286051 bytes flash / 23832 bytes global RAM. The downloaded library archive matched the SHA-256 in the installed Arduino library index. Build artifacts are under `.tools/esp32-usb-build`. Upload is a separate operator action after the physical review; no upload command was executed.

Machine-readable frame and journal schemas are `packages/contracts/schemas/v1/esp32-usb-1.schema.json` and `esp32-usb-events-1.schema.json`. The existing mock protocol schema is preserved.

Firmware API references: [ArduinoJson 7 deserialization](https://arduinojson.org/v7/tutorial/deserialization/), [Espressif Arduino-ESP32 LEDC API](https://docs.espressif.com/projects/arduino-esp32/en/latest/api/ledc.html). LEDC is used only for the passive buzzer.

## Phase 1: private raw diagnostics

Do not edit the Resident Portal `.env` or restart Cloudflare. Keep active kiosk sessions resolved before changing the Local API hardware owner.

From the repository root:

```powershell
npm.cmd run serial:list
# Create a separate gateway credential once. Existing credentials are never overwritten.
node -e "const fs=require('fs'),c=require('crypto');fs.mkdirSync('.tools',{recursive:true});fs.writeFileSync('.tools/serial-bridge-token',c.randomBytes(32).toString('hex'),{flag:'wx'});"
Copy-Item apps/serial-bridge/.env.example apps/serial-bridge/.env
```

Protect the token/journal/config files with the normal private local-user permissions. Review COM5 and its USB identity in the copied file. Leave calibration blank and `SMARTCYCLE_SERIAL_SENSOR_EVENTS=false`. Start the bridge:

```powershell
node --env-file=apps/serial-bridge/.env apps/serial-bridge/src/main.mjs
```

Alternatively set the same variables in the current shell and run `npm.cmd run serial:bridge`. The npm command does not implicitly load a dotenv file. Use only one program for the COM port: close Arduino Serial Monitor/Plotter before starting the bridge. Opening an ESP32 UART adapter can reset the board through driver DTR/RTS behavior; the boot epoch and new handshake are checked rather than assuming an existing operation survived.

In a second terminal, query the existing private control API without printing the credential:

```powershell
$gatewayAuth = @{ Authorization = 'Bearer ' + (Get-Content -Raw .tools/serial-bridge-token).Trim() }
Invoke-RestMethod http://127.0.0.1:8765/v1/status -Headers $gatewayAuth
```

Raw values are under `diagnostics.sensors`. No Laravel watcher/session is needed in Phase 1. Opening USB and reading physical sensors are operator bench tests, separate from the automated verification below.

## Calibration

The host converts **grams = (raw - tareRaw) / countsPerGram**. Negative countsPerGram is valid; neither host nor backend takes an absolute value of the mass. Negative mass, saturation, zero/invalid factors, unstable readings and measurements outside the reviewed mass range cannot produce usable inspection weights.

1. Mount the load cell as it will be used, allow warm-up and inspect mechanical loading. Record fresh unloaded HX711 readings; do not automatically tare with a bottle present.
2. Record at least ten fresh raw samples for each of two distinct accurately known masses. Use firmware frame sequences to distinguish fresh samples when copying raw telemetry. Repeat unloading/loading to check drift.
3. Record at least one independent known holdout mass not used for the fit. Choose the stability/error tolerance for the actual apparatus; do not treat the example tolerance as physical approval.
4. Prepare a private JSON input with `emptyRaw`, `references: [{grams,raw:[...]}]`, `holdouts: [{grams,raw:[...]}]`, and `policy: {maxSpreadGrams,minGrams,maxGrams,passageBlockedCm,passageClearCm}`. Each raw array needs at least ten readings. Distances are centimeters measured in the installed drop path.
5. Run the offline fitter, which opens no device:

```powershell
node apps/serial-bridge/src/calibrate.mjs .tools/calibration-samples.json .tools/reviewed-calibration.json
```

The output intentionally has `reviewed:false`. Check repeatability, holdout error, overload behavior, drift, polarity and actual passage thresholds before setting it true. `calibration.example.json` is invalid/unreviewed by design and cannot silently enable weighing. The fitter supports negative slopes and rejects zero slope, unstable series and bad holdouts. Put the same reviewed file path in Node's `SMARTCYCLE_CALIBRATION_FILE` and Laravel's `GATEWAY_CALIBRATION_FILE`. Restart only the serial bridge after changing calibration, with no unresolved operation.

At runtime eight or more fresh samples spanning at least 750ms (maximum 1800ms window, no gap over 250ms) must fit the configured spread tolerance. Laravel recomputes mass from rawMean, tare and signed factor, checks the calibration ID, sample count/span, raw spread and reviewed mass range. A firmware-reported gram value is never trusted.

## Phases 2-3: connect the actual kiosk stages and QR

Only after the Phase 1 checks, configure `apps/local-api/.env`:

```dotenv
GATEWAY_ENABLED=true
GATEWAY_DRIVER=usb-serial
GATEWAY_URL=http://127.0.0.1:8765
GATEWAY_TOKEN_FILE=C:/xampp/htdocs/SmartCycle/.tools/serial-bridge-token
GATEWAY_CALIBRATION_FILE=C:/xampp/htdocs/SmartCycle/.tools/reviewed-calibration.json
KIOSK_SIMULATION_ENABLED=false
```

Preserve existing device credentials, local database and Central API configuration. Physical resident linking needs the existing Central API integration enabled and configured. `resident-mock` and `resident-https-mock` remain supported; the existing private `resident-loopback` option is also accepted when its `CENTRAL_RESIDENT_LOOPBACK_ENABLED=true` gate and exact loopback device-API URL are configured. Do not invent/re-provision a new resident database or overwrite credentials. Existing authority development restrictions and the unapproved demonstration-only rate policy remain in force.

In `apps/kiosk/.env.local`, retain its server-only device-token path and set:

```dotenv
VITE_HARDWARE_ADAPTER=usb-serial
VITE_RESIDENT_LINKING=true
VITE_QR_SCANNER=disabled
```

Set Node `SMARTCYCLE_SERIAL_SENSOR_EVENTS=true` and the reviewed calibration path. Start the bridge, Local API, watcher and kiosk in separate terminals:

```powershell
# Terminal 1, root:
node --env-file=apps/serial-bridge/.env apps/serial-bridge/src/main.mjs
# Terminal 2, apps/local-api (use the existing configured loopback port):
../../.tools/php/php.exe artisan serve --host=127.0.0.1 --port=8000
# Terminal 3, apps/local-api; replace YOUR-EXISTING-DEVICE with its provisioned name/UUID:
../../.tools/php/php.exe artisan smartcycle:gateway-poll YOUR-EXISTING-DEVICE --watch
# Terminal 4, root:
npm.cmd dev
```

Do not start duplicate servers on occupied ports. Restart only the affected local API/Vite processes after configuration changes; no automatic configuration edit or live service restart was performed by this implementation. Clear a previously enabled Laravel config cache using the normal deployment procedure. The Resident Portal remains on its existing port 8085 and existing Cloudflare service.

The UI shows USB connection, calibration status and optional raw/distance diagnostics even before a session. Starting a USB inspection allows the existing phone QR to appear before material approval; normal mock mode still keeps its original inspection-before-QR behavior. Phone password login/Remember Me and the registration-success QR remain unchanged. Backend activation still checks device/session ownership. The firmware receives only an operation UUID, never a resident ID or phone number.

The watcher verifies Central API `status=active`, session and resident reference, current account status and admissionUntil before renewing a bridge lease lasting at most five seconds. Offline, expired or mismatched identity stops processing. An IR/weight observation before linkage is diagnostic only; passage cannot become an accepted resident transaction. During physical commissioning do not drop objects into an unverified mechanism; use a controlled sensor test jig.

## Protocol, timeouts and replay handling

Serial LF-delimited UTF-8, version `smartcycle-usb-1`, maximum 4096 bytes per incoming frame. CRLF is accepted. Partial frames expire after two seconds and discard to the next newline. Invalid UTF-8, duplicate/escaped JSON keys, unsupported fields/versions, nonfinite/out-of-range data, counter rollback and a different board identity cause a fault.

Sample:

```json
{"protocolVersion":"smartcycle-usb-1","boardId":"smartcycle-esp32-001","bootId":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","sequence":17,"uptimeMs":2040,"type":"sample","operationId":null,"payload":{"presence":true,"raw":-1000,"distanceCm":25}}
```

Raw ADC counts are signed integers; saturated/unavailable samples and echo timeouts are null. ESP32 uses uptime/boot epochs rather than pretending to know UTC. The host checks monotonic counters and bounded host/uptime drift and supplies its local epoch time only when journaling a fresh business observation. No entire buffered burst can qualify as a stable measurement.

Command envelope:

```json
{"protocolVersion":"smartcycle-usb-1","commandId":"10000000-0000-4000-8000-000000000001","bootId":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","operationId":null,"action":"hello","payload":{}}
```

Actions are `hello`, `bind_operation`, `inhibit`, `clear_operation`, and bounded `beep` patterns. ACK frames use the same sample envelope with `type=ack`, and payload `{commandId,action,accepted}`. ACK must match command, boot and operation; it proves receipt only. Firmware bounds command size/nesting and remembers recent command IDs without replaying effects. Neither serial commands nor HTTP routes accept servo angles/PWM/pins.

Node deduplicates frame identities, persists its head/operation/command outcomes and event cursor in its own FULL-synchronous SQLite journal, and uses exclusive process ownership. Intent is recorded before serial writes. Lost outcomes remain unknown and are not replayed. It translates only `bottle_detected`, evidence-bearing `measurement_received`, `passage_observed`, and `device_error` into a distinctly versioned `esp32-usb-events-1` envelope on the existing gateway interface (the Python mock retains `esp32-proposal-1`). Laravel uses its existing durable receipt cursor, IDs, event hash and operation sequence; reconnects do not duplicate business observations.

- ACK timeout: 2 seconds, at most eight outstanding serial commands.
- Liveness timeout: 2.5 seconds without a fresh frame.
- USB reconnect enumeration: once per second. A configured serialNumber/VID/PID follows one unique adapter across COM changes; missing/ambiguous identity stays disconnected. Without USB identity, only the exact configured COM path is tried.
- Stable-weight acquisition timeout: 15 seconds.
- Passage: establish at least three clear samples after weighing, then two blocked and two clear samples with IR clear; blocked path must clear within 3 seconds and inspection within 30 seconds. Null echo never proves clear passage. These candidate timings need actual installation verification and may miss fast passages; they are not physical certification.
- Reboot, disconnection, malformed frame, backend failure or unknown command stops the active operation. Diagnostics can reconnect, but the active operation is not automatically resumed or replayed.

## Reviewed diagnostic-session cleanup

Keep journals and retained observations. Never reset/delete databases, change balances, replay motor proposals, or fake `reset_complete` to clear a fault.

After removing the test object, disconnecting actuator power and inspecting the opening, stop the gateway watcher temporarily and leave the Node bridge running. The operator can archive a sensor-only session with:

```powershell
# apps/local-api:
../../.tools/php/php.exe artisan smartcycle:serial-end YOUR-EXISTING-DEVICE --opening-reviewed --actuator-disconnected
```

This requires a fresh connected bridge, at least eight stable clear/unloaded samples spanning 750ms, no outstanding serial command, both operator confirmations, and no physical confirmation or local transaction. It clears only software operation binding and archives the session with gate state still unknown; it never asserts mechanical safety or awards points. Resume the watcher afterward. A session with a transaction must use normal reconciliation instead.

A bridge crash retains its `.lock` file. Check the recorded PID and confirm that no process owns that journal or COM port before removing only the stale lock file. Preserve the SQLite journal and all receipt records. A replacement/rewound journal is rejected by Laravel and requires operator reconciliation, not cursor reset.

## Automated results

All automated sensor events were synthetic; no physical COM port was opened by the tests. All test resident/points operations used isolated temporary databases. No active database migration, account deletion, real balance change, live SMS, firmware upload, servo movement or Cloudflare restart was performed for this task.

| Check | Result |
| --- | --- |
| Serial protocol/transport/journal/security/calibration | 20 tests passed |
| Local API, including 9 new serial tests | 53 tests passed, 432 assertions |
| Kiosk unit tests | 88 tests passed |
| Synthetic ESP32 -> Node -> real Laravel -> kiosk -> existing phone QR | 1 browser test passed; confirms persisted passage observation, zero local transactions, zero resident points, disconnect/reconnect stop |
| Existing Python gateway -> Laravel -> kiosk | 1 browser test passed, including ACK/gate/deposit/reset regression |
| Central API authentication/TextBee/QR/transactions | 68 tests passed, 427 assertions |
| Existing resident/kiosk browser regression | 4 passed; serial-only case skipped in that runner and executed separately above |
| Frontend lint and both builds/type checks | Passed |
| Edited PHP formatting | Passed; repository-wide Pint still flags the two pre-existing unchanged files `SupervisedLoginSms.php` and `GatewayBridgeTest.php` |
| Private resident entry / Cloudflare route tests | 38 integration checks and 2 tests passed |
| Firmware compilation | Passed; no upload |

Commands from the root:

```powershell
npm.cmd run test:serial
npm.cmd run test:serial:integration
npm.cmd test
npm.cmd run lint
npm.cmd run build:all
node scripts/test-resident.mjs
node scripts/test-browser.mjs --gateway
.tools/php/php.exe apps/local-api/vendor/phpunit/phpunit/phpunit -c apps/central-api/phpunit.xml
# apps/local-api:
../../.tools/php/php.exe artisan test
../../.tools/php/php.exe vendor/bin/pint --test
```

`serial.spec.ts` only runs with the dedicated isolated serial fixture. Its injection server lives in a test-only module, imports no serialport driver and requires a protected localhost endpoint plus an isolated `.tools/resident-*` database path. Production bridge code has no injection route. Test screenshot: `.tools/serial-kiosk-integration.png`.

## Physical hardware test procedure (still required)

1. Identify the exact board and adapter; keep MG996R power/signal disconnected. Inspect shared ground, HX711 supply/interface voltage, HC-SR04 divider and GPIO35 input-only wiring. Confirm no servo pin output at startup/reset with suitable instrumentation.
2. Compile/upload the reviewed firmware separately. In Phase 1, confirm boardId/boot epoch, sequence and 115200 baud, then verify wrong-board firmware stays inhibited. Confirm unplug/replug and COM reassignment use only the configured adapter; verify a second process cannot take the port.
3. Exercise IR absent/present/noise and verify actual polarity/debounce. Check HX711 missing/disconnected/saturated/noisy conditions produce unavailable data rather than stable zero. Collect known-mass calibration and independent holdout measurements, including negative-factor behavior if that is the actual cell orientation.
4. With a safe test jig, measure ultrasonic clear/blocked/clear responses, missed/fast passages, reflective/angled targets and missing echo. Verify that touching only the ultrasonic sensor cannot count a deposit or identify PET.
5. Enable sensor observations and the watcher. Link an approved resident through the existing recycling QR on their phone. Verify the kiosk shows committed IR/weight stages and a passage observation, while both kiosk count and Resident Portal balance stay unchanged. Registration-success QR remains a separate login link.
6. Repeat while not linked, after QR/admission expiry, with Local/Central API stopped, with malformed serial lines and after USB loss. The operation must stop, preserve observations and require review. Reconnect must not add counts, resume a previous drop, or replay commands.
7. Perform reviewed sensor-only cleanup without deleting data. Recheck phone registration, password login, Remember Me, SMS recovery and both QR workflows on the existing deployment.
8. Before Phase 5 or real rewards, establish a reviewed PET/material acceptance process, approved points policy, servo power/mechanical design and independent gate/deposit/reset feedback. Extend the existing correlated-confirmation state machine and repeat failure tests under controlled supervision. Do not merely convert an ultrasonic transition into the currently blocked physical-confirmation events.

## Files and data impact

New code: `firmware/esp32-usb/*`; `apps/serial-bridge/src/*`; `apps/serial-bridge/tests/*`; `apps/serial-bridge/.env.example`; `apps/serial-bridge/calibration.example.json`; `apps/local-api/app/Services/SerialEvidence.php`; `apps/local-api/tests/Feature/SerialBridgeTest.php`; `apps/kiosk/src/components/HardwareStatus.tsx` and its test; `tests/resident-browser/serial.spec.ts`.

Extended existing code: `GatewayBridge`, `GatewayProtocol`, `GatewayClient`, `KioskOperations`, `ResidentAuthority`, `KioskController`, `KioskLinkController`, gateway config, console commands, kiosk `App`, `BottleWorkflow`, `ResidentLink`, `DurableHardwareAdapter`, session controller/hook/tests and CSS; root package scripts; two versioned USB contract schemas; isolated resident test runner; `.env.example` files; `.gitignore`; hardware documentation. Both apps were rebuilt; regression screenshots refreshed.

No new Laravel migration or transaction route is needed. The bridge creates only its private transport journal when started. Existing authentication/SMS implementation, Central API ledger, local transaction/outbox schema and registered identities remain in place. Active hardware configuration was deliberately not switched automatically; complete the physical review and opt-in setup above first.
