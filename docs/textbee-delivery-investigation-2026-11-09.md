# TextBee delivery investigation — 2026-11-09

## Follow-up: dashboard delivery confirmed

Later authenticated, GET-only history inspection confirmed delivery to the approved destination ending 5848 at 21:48:45 Manila on November 9, using the same device configured in SmartCycle. The device heartbeat was fresh on this follow-up. The earlier modem failure is historical evidence, not proof that the phone is still failing.

The current SmartCycle blocker is its persistent local daily budget: limit 1, used 1, remaining 0. The old failed submission still consumes that allowance. TextBee dashboard messages do not pass through this application budget. Other destinations also require an allowlist entry; only one recipient is configured.

Compared the adapter with the official TextBee API documentation: fixed POST `https://api.textbee.dev/api/v1/gateway/send-sms`, JSON `recipients`, `message`, `deviceId`, and `x-api-key` are correct. The configured device matches the user's dashboard example. One production sender implementation exists; the other URL references are GET-only diagnostics and HTTP-mocked tests. No duplicate SMS environment keys were found in either backend environment file, and no central config cache exists. The shared service source lives under local-api, but the central bootstrap explicitly loads `apps/central-api/.env`; the kiosk's `apps/local-api/.env` does not configure resident SMS. Resident Vite proxies `/resident-api` to port 8002 by default.

No new SMS was sent, and no budget or recipient was changed by this follow-up. An increase from daily budget 1 to 2 would permit at most one additional local attempt now (hourly budget remains 1), but requires operator approval. It would not remove allowlisting, OTP limits or delivery uncertainty.

The previous real SMS **failed on Android**, with error `111 / RIL_MODEM_ERR`. HTTP 200 established queue acceptance only. Authenticated GET requests returned both batch and message status `failed`, no `sentAt`, and no `deliveredAt`. No additional SMS was sent during this investigation.

## Evidence

Times below are Asia/Manila on November 9, 2026:

| Event | Time |
| --- | --- |
| Local attempt reserved | 20:04:33 |
| Provider request / push received on phone | 20:04:35 |
| Android send attempted | 20:04:42 |
| Phone reported modem failure | 20:07:08 |
| OTP expired | 20:09:33 |

Provider and phone clocks differ slightly; millisecond ordering across them is not reliable. The challenge is also `replaced`. The masked destination `***5848` matches the original challenge, but is absent from the current allowlist. The inspected database has one TextBee attempt; the 1/hour and 1/day budgets were both exhausted at inspection. Failed attempts remain counted. The daily slot naturally becomes available after November 10 at 20:04:33, provided no later attempts are made.

The device API authenticates successfully and reports an enabled device, recent heartbeat, Wi-Fi, and two SIMs in service (subscription 2/slot 0 and subscription 1/slot 1). The failed message supplies no usable `simUsed` identifiers. Wi-Fi/heartbeat confirms gateway connectivity, not cellular SMS functionality. SMS permission is not exposed by this device endpoint. Battery-optimization exemption was false, but the phone received and processed this request, so background suppression is not established as its cause.

Android defines [RIL_MODEM_ERR](https://developer.android.com/reference/android/telephony/SmsManager#RESULT_RIL_MODEM_ERR) as a modem error. The failing layer is the phone's SMS/radio path; the particular SIM, carrier restriction, balance or modem condition is not proven. [TextBee status documentation](https://textbee.dev/docs/sending-sms/delivery-status) distinguishes push receipt, send attempt, carrier acceptance and delivery.

## Corrections

The live environment actually selected TextBee with real sending enabled, contrary to the handoff. Restored `RESIDENT_SMS_DRIVER=mock` and `RESIDENT_SMS_REAL_ENABLED=false`, preserving other environment entries. No key, device, recipient, budget, identity, transaction or balance was replaced.

Added `TextBeeDiagnostics` and `resident:textbee-status [--reference=<UUID>] [--connect]`. This local CLI-only command opens SQLite read-only, uses GET requests with bounded timeouts and no redirects/retries, masks recipients, and emits only selected safe metadata. It keeps local submission outcome separate from later provider status. Unknown/missing status never becomes a delivery claim. No public route, database migration or authentication bypass was added.

## Operator actions on the HONOR phone

1. Open Settings → Apps → TextBee → Permissions and confirm SMS permission. Check TextBee's own permission/device screen. Exact labels may vary by MagicOS version.
2. Open Settings → Mobile network → SIM management. Identify the active SIM with SMS credit/service and confirm it is the intended outgoing SMS SIM. Two registered SIMs do not identify which one Android chose. Do not guess a subscription ID or change server routing without confirming it.
3. Check airplane mode is off, the intended SIM is enabled, and the carrier account permits outbound SMS. If service remains abnormal, restart the phone and consult the carrier about the modem error. Do not send a diagnostic SMS yet.
4. For reliable background operation, search Settings for App launch, select TextBee, turn off automatic management and allow auto-launch, secondary launch and background operation. Under Battery optimization, exempt TextBee. [HONOR guidance](https://www.honor.com/my/support/content/en-us00406916/) describes these controls. This addresses future reliability, not a proven cause of the recorded failure.
5. Keep TextBee open and connected, then rerun `resident:textbee-check --connect` and `resident:textbee-status --connect`. These checks send no SMS.

Another send is **not ready yet**: phone-side repair and intended recipient require operator confirmation, the prior recipient is not currently allowlisted, and the daily budget remains consumed. After those blockers are resolved, obtain explicit authorization for one fresh controlled test, with unchanged budgets. Native-phone SMS tests also count as additional messages and require authorization. Never reuse the expired OTP or reset budget records. Delivery must be confirmed by provider evidence and/or the recipient, never inferred from HTTP 200.

## Verification

Resident API/OTP/TextBee tests: 40 passed, 246 assertions. Local API: 38 passed, 338 assertions. Kiosk unit tests: 62 passed. Diagnostic tests cover GET-only requests, no local database changes, masking, phone failure evidence, batch-completion ambiguity, provider errors and mismatched batches. Kiosk browser regressions: 51 passed across three resolutions. Resident browser integration: 2 passed on the separate rerun. Both TypeScript/Vite builds and targeted PHP formatting passed. An earlier resident run timed out at an account-page heading and a concurrent build failed with Node memory allocation; both passed when rerun separately, without application changes. Browser suites regenerated their simulated verification screenshots. These are software checks, not evidence of real SMS delivery.
