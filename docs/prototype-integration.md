# Capstone prototype integration

## Implementation checklist and actual status

| Component | Status | Evidence / remaining requirement |
| --- | --- | --- |
| Existing kiosk, portal, local persistence, OTP, QR, outbox | Simulated transaction workflow; existing software retained | Authenticated software tests; no physical deposit |
| Twilio SMS adapter | Implemented but not live verified | Provider HTTP fakes; actual preflight reports all activation fields false |
| TextBee SMS adapter | Implemented, opt-in and HTTP-mocked | Previous real submission traced by GET: Android error 111; no delivery; mock restored |
| Device-authenticated outbound HTTPS QR/ledger adapter | Implemented but not deployed | Route, authorization, idempotency and HTTP-client tests; no public hostname/certificate supplied |
| Serial inventory | Executed, no ports reported | Windows SerialPort inventory and commissioning list; no port opened |
| Receive-only serial capture and calibration tools | Implemented but not physically verified | Parser/lock/calibration-math tests use synthetic fixtures only |
| ESP32 sensor-diagnostic firmware candidate | Source prepared; compilation and physical validation blocked | No board/core/compiler, approved pin map or sensor specifications supplied |
| Gate-position, deposit and reset feedback | Blocked by external requirements | Existing component list does not establish independent confirmation sensors |
| Servo/buzzer actuation and full transaction firmware | Not implemented for real hardware; locked | Wiring/power/mechanics/emergency behavior, feedback and operator authorization required |
| Physical recycling and real Eco-Points | Blocked; not verified | No physical evidence or approved acceptance/points policy |
| Rewards | Disabled | No approved inventory, conversion or fulfillment rules |

This repository has no Git metadata. Before edits, a source checkpoint was created at `.tools/prototype-checkpoint-20261108-221455.zip` (231 files, per-file SHA256 manifest; archive SHA256 `29e6172039ed27dd54cddecfb1074204b25bda15b3b0e770abb1bbcc3bf4e3c7`). It excludes credentials, dependencies and databases. Existing private database backups and keys are preserved. Do not serve `.tools`.

## SMS activation gate

The separate TextBee adapter uses the official [send SMS](https://textbee.dev/docs/sending-sms/sending-sms) and [device](https://textbee.dev/docs/devices) API. It defaults to mock SMS, requires local-environment opt-in, an enabled device with a recent heartbeat, a private API key, an explicit fixed device ID, an operator-confirmed E.164 allowlist and persistent hourly/daily budgets. `resident:textbee-check --connect` makes one read-only device request; `resident:textbee-test <recipient> --send --operator-confirmed` is the only manual test-send path. Both the server-side approval setting and CLI confirmations are required. No secrets are emitted in readiness output or application logs. Queue/dispatch acceptance is not delivery. Keep all actual OTP recipients restricted to the commissioned allowlist; do not enable a real resident population.

The new `twilio` driver uses Twilio's [Messages API](https://www.twilio.com/docs/messaging/api/message-resource) and a configured Messaging Service. Review the provider's [Philippine sender and delivery requirements](https://www.twilio.com/en-us/guidelines/ph/sms) before activation. Credentials stay server-side. Connect/read deadlines are bounded; there are no automatic retries or redirects. Rejection and network uncertainty invalidate the local challenge. Logs contain the challenge ID, validated provider message ID, bounded status and HTTP result, never code, message body, phone number or credentials. Provider queued/accepted/sent states are not proof of delivery; only resident OTP possession authenticates. Use the private message ID to inspect final delivery in the provider console; asynchronous callbacks are not installed.

From the repository root, this command performs **no network request**:

```powershell
.tools/php/php.exe apps/central-api/artisan resident:sms-preflight
```

Before sending any real test: provide a verified provider account, private credentials, approved Messaging Service/sender and one approved Philippine test recipient; obtain explicit operator authorization for the chargeable send. Then configure `RESIDENT_SMS_DRIVER=twilio`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_MESSAGING_SERVICE_SID`, `RESIDENT_SMS_APPROVED_RECIPIENT`, and both `RESIDENT_SMS_REAL_ENABLED=true` and `RESIDENT_SMS_OPERATOR_APPROVED=true` in the isolated prototype environment. Every other recipient remains rejected. No flags or credentials were enabled in the normal environment. Do not use a real resident directory for commissioning. General production authority activation remains blocked; this local-environment prototype profile is not a production rollout.

## Phone-accessible architecture

The browser visits only the HTTPS Resident Portal. The kiosk sends outbound authenticated HTTPS requests to `/device-api`; it never receives public inbound requests. The new `resident-https-mock` driver reuses existing central contracts and keeps `mock-central` provenance. It does **not** upgrade simulated receipts into real transactions. Registered device credentials are hashed at the account service and remain private on the mini PC. Device routes reject browser Origin/cookie requests; resident routes retain session/CSRF/ownership checks. Link creation retries use an encrypted idempotency response stored atomically; QR tokens remain expiring and single-use.

Prepare a separate hosted prototype database/environment and TLS host using `deployment/prototype/resident.env.example`, `deployment/prototype/kiosk.env.example` and `deployment/nginx/resident-prototype.conf.example`. Templates are uninstalled and the placeholder host is not real. Never serve the repository or kiosk dist from that hostname. Keep the existing production template disabled. Do not copy fictional balances into a future real ledger.

On an existing **backed-up** resident database, run `resident:migrate-mobile` if needed, then `resident:migrate-prototype`. Provision the same device UUID with `resident:register-device <id> --token-file=<new-private-file>` and securely install that token only on the mini PC. After hosting review, set `RESIDENT_REMOTE_DEVICE_API=true`, exact `RESIDENT_ORIGIN=https://<approved-host>`, Secure cookies and private storage on the resident host. On the mini PC use `CENTRAL_DRIVER=resident-https-mock`, `CENTRAL_API_URL=https://<approved-host>/device-api`, the device UUID/token file and explicit sync opt-in. Existing development QR opt-in and simulation labels remain. No reverse proxy to port 5173, 8000 or 8765 is needed or permitted. Verify with an actual phone before claiming access works. No host or phone test has been performed.

## Sensor-only commissioning

```powershell
# Inventory only; does not open ports.
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway.commissioning list
```

The inventory executed here returned `ports: []`. No firmware was flashed and no serial port was opened. See [firmware candidate and wiring requirements](../firmware/esp32-commissioning/README.md). Install the optional pinned serial extra only when commissioning is approved:

```powershell
apps/hardware-gateway/.venv/Scripts/python.exe -m pip install pyserial==3.5
# ONLY after actual wiring/power review and explicit permission to open the identified port:
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway.commissioning capture --port <COM-port> --usb-serial <verified-USB-serial> --approved-open --seconds 30 --output <new-private-evidence.jsonl>
# Operator-supplied repeated known masses and raw samples; never use fixture data as calibration:
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway.commissioning calibrate --samples <measured-pairs.json> --max-error-grams <approved-tolerance>
```

Calibration input is an array of `{ "knownMassGrams": <measured reference>, "raw": <captured HX711 count> }`, with unloaded and two distinct known masses and repeats. Output is a candidate linear fit and residual check, not calibration certification. Validate independent holdout masses, mechanical mounting, temperature, drift, overload, missing-sensor and full-bin behavior. Record reference-mass provenance and operator observations. The capture tool creates a new file exclusively and stops on silence, malformed data, duplicates, counter rollback or reboot. It has no write API or path into transaction ingestion. [pySerial documents possible RTS/DTR changes on opening](https://pyserial.readthedocs.io/en/latest/pyserial_api.html), so even receive-only opening needs approval.

The ESP32 candidate uses `smartcycle-telemetry-1` diagnostics with random boot IDs, sequence and uptime. Unconfigured/faulty sensors are null. No guessed gate/reset/deposit confirmations are generated. Existing mock protocol/transport remains unchanged. Full firmware must add an approved authenticated handshake, clock/boot mapping, durable command deduplication, independent safety feedback, watchdog and tested recovery before any business-event adapter can be enabled.

## Acceptance policy and physical release gate

IR plus mass cannot identify PET. Before a physical trial, approve a supervised policy specifying who confirms material and bottle condition, permitted mass range based on real samples, invalid/unstable-reading rejection, bin-full inhibit, and how gate-open, collection deposit and safe reset are independently sensed. A servo ACK or elapsed timer cannot confirm deposit. A real transaction adapter must use a separate provenance/version from mock inputs and require authenticated device evidence, fresh correlation, unique operation/event IDs and independent outcome confirmation. Real points must remain pending until the authoritative service validates this evidence under approved rules. No such physical adapter or approved rules exist yet.

Before any actuation: document board/pins and sensor models; verify voltage/grounding and servo supply; inspect travel limits/clearances and occupancy hazards; prove emergency stop and safe power-loss behavior; obtain explicit observed-test approval. Test sensors first, then separately authorize servo/buzzer tests, then test full deposit, rejection, full bin, jam, serial loss, restart, duplicate/reordered events and safe recovery. Preserve actual raw logs and operator-signed outcomes. Do not convert software fixtures into physical evidence.

## Commands and presentation sequence

The complete existing **software** system remains:

```powershell
node scripts/dev-local.mjs
npm.cmd run test:resident:integration
npm.cmd run test:gateway:integration
npm.cmd run test:central:integration
```

The launcher reuses healthy loopback services at resident 5174/API 8002 and kiosk 5173/API 8000. Integration commands create isolated, explicitly simulated databases; they are not physical commissioning commands. Existing [Phase 6](deployment/phase-6.md) instructions cover the separately authorized mock gateway watcher. No single command can legitimately run a complete physical prototype until the release gates above are satisfied.

Presentation order: show OTP registration/sign-in (label mock or show operator-observed real delivery), scan kiosk QR (label local or show actual phone HTTPS access), demonstrate bottle detection/raw measurement, authorized servo response, independent deposit evidence, persisted transaction, authoritative points, portal history, then duplicate/recovery behavior. Mark each step with its actual verification status. If physical prerequisites are missing, use the existing isolated software demonstration and clearly identify all sensor events, receipts and points as simulated. Do not perform motor tests during a fallback software presentation.


## TextBee investigation — 2026-11-09

The previous queued SMS reached Android but failed with modem error 111. Added read-only CLI batch/device diagnostics. Real sending is disabled; no additional SMS was sent. See [evidence and phone-side steps](textbee-delivery-investigation-2026-11-09.md).
