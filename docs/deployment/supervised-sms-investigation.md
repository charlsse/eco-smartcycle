# Supervised login SMS investigation — 2026-11-11

No new real SMS was submitted, no grant was extended/recreated, and no resident database records were changed during this investigation.

## Correlation and outcome

Recipient: existing account ending **0036**. Request/challenge reference: `e648b403-1536-4d67-a3b3-5448507f5e11`.

| Event | Manila time, 2026-11-11 |
|---|---|
| One-use authorization armed | 20:35:20 |
| Failed login challenge created | 20:40:49 |
| Challenge expiration | 20:45:49 |
| Authorization expiration | 20:50:20 |

The encrypted authorization contains this same challenge reference and is **consumed**. The challenge is a failed login targeting the same existing resident ID, with zero verification attempts. The request was within the grant's lifetime. The recipient remains allowlisted. Account-row and transaction-ledger fingerprints match the pre-test baseline.

The public response was HTTP **503**, `error.code=sms_unavailable`, with the fixed `ResidentSmsUnavailable` message. The original `ResidentOtp` catch discarded the cause; neither the central log nor the consumed grant recorded the failing preflight's underlying reason. Consequently the exact historical provider/device/network reason **cannot be recovered** from available evidence. Earlier read-only checks intermittently timed out, but that does not establish that this particular request timed out.

There is **no `textbee_attempts` row for this reference**. The code reserves that row before POST submission, so the failed request did not reach SMS submission. It failed after consuming the authorization and before completing submission reservation: device preflight, configuration/admission, or reservation itself. A provider device-status GET may have occurred; its historical outcome was not retained. No batch exists to inspect for this request. There is no evidence of a queued, sent, delivered, or carrier-failed message; OTP authentication did not complete.

## Budgets and environment

At the failed request:

- Hourly TextBee budget: **0 used / 20 allowed**.
- Rolling daily TextBee budget: **5 used / 20 allowed**.
- Neither limit was reached. No limit, recipient restriction, OTP expiration, or security control was bypassed/reset.

The listener and launcher status show resident entry `127.0.0.1:8085` forwarding to the dedicated central process at `127.0.0.1:8003`. A live GET to the assigned HTTPS portal returned a CSRF token and the Secure/HttpOnly `smartcycle_resident_tunnel` session cookie. The grant can only be consumed under that cookie profile with the HTTP driver set to **mock**, confirming it was visible to the intended request environment. Successful grant decryption also confirms key compatibility.

The ordinary central CLI uses **textbee** from its existing environment; the tunnel deliberately overrides the driver to **mock** and real-send flags to false. During the one supervised call only, the service temporarily sets the real/operator flags and calls TextBee directly, restoring flags in `finally`. This intentional difference is not a stale configuration defect. Central configuration caching is absent; the bootstrap explicitly selects the independent central cache location. Current read-only TextBee readiness passed during investigation; that is not proof of historical readiness or SMS delivery.

## Changes and regression tests

- Log sanitized preflight reason/stage, request reference, readiness booleans, HTTP status when available, active driver and configuration-cache state. Never log phone numbers, OTPs, tokens, or provider bodies.
- Log OTP transport exceptions by type and status only; include a non-secret request identifier in future `sms_unavailable` responses for correlation.
- Allow five seconds to connect and ten seconds total for read-only device checks, replacing the earlier two/five-second limits. No automatic network retry or SMS resend was added; submission timeout and recipient/budget controls remain intact.
- Mock timeout regression verifies consumed authorization, no SMS POST, no sending-budget reservation, and restoration of mock flags. Central suite: **49 tests / 310 assertions passed**. Resident-entry suite: **37 checks passed** using isolated databases and mock OTPs.

The old cause cannot be reconstructed by these changes. A further real test requires **new explicit authorization**; the original grant remains consumed and cannot resend. No new grant has been armed.

## Final read-only readiness checkpoint

Assessment: **NOT READY — `connection_timeout` on the latest authenticated device-status GET**, despite the revised timeout. The preceding GET succeeded (`authenticated_device_connected`): device enabled, Wi-Fi reported, heartbeat age 1,294 seconds within the 2,100-second window. Authentication works, but connectivity is intermittent; a successful health GET does not establish SIM service or delivery readiness.

Unchanged current limits: TextBee hourly 0/20, daily 5/20; recipient ending 0036 allowlisted; OTP phone requests 4/5 per hour; source requests 5/20 per hour; phone cooldown 0 seconds. The file-cache minute counters were read directly without incrementing/resetting them: request 0/10, verification 0/20, resident aggregate 0/90. The original grant is still consumed; no live grant was created and no SMS was submitted.

Additional isolated HTTP regression now exercises a fictional existing account, real CSRF/session handling and a simulated TextBee preflight/submission. Verification authenticates the same resident ID, the resident count remains one, and real-send flags return to false. The pre-submit failure regression asserts a sanitized reference/stage/`connection_timeout` log and no POST. A separate mock test asserts the actual HTTP options (connect timeout 5 seconds, total timeout 10 seconds) and exactly one GET invocation on timeout.

Before any future real attempt, connectivity must pass a fresh check and the operator must obtain new explicit approval. No resend, grant extension, limit change, account change, or database reset is authorized by this checkpoint.

## TextBee network and Android gateway follow-up

No tunnel, production SMS configuration, account, database, or security restriction was changed. Four independently initiated, authenticated device-status GET probes all returned HTTP 200 with the configured device identity, using the same five/ten-second connection/total timeouts. Default/forced-IPv4 total times were 2.304/0.820/0.975/0.798 seconds. Both default samples already used IPv4; no proxy environment was present and no configuration cache was active. This sampling does not reproduce the earlier timeouts and cannot determine whether their origin was the network path or provider infrastructure. No API authentication rejection or evidence requiring an IPv6 configuration change was observed.

The returned Android snapshot reported Wi-Fi, device and heartbeats enabled, SIM `IN_SERVICE`, signal level 5, no power-save/idle mode, and battery-optimization exemption false. These are provider snapshots, not proof of current SMS permission or delivery; the device API does not expose SMS permission. Battery optimization may affect background activity, but causation was not established.

The final official readiness GET succeeded at the API level but returned **NOT READY — `heartbeat_outdated`**, heartbeat age **2,136 seconds** against the unchanged **2,100-second** window. Last reported heartbeat: **20:33:29 Manila time, 2026-11-11**. Keep TextBee open on the Android gateway and send a fresh heartbeat before another read-only assessment; no SMS authorization is implied.

Mock regression results: central suite **51 tests / 325 assertions passed**, resident entry **37 checks passed**. During the review, FileStore was found to ignore the test's `CACHE_PREFIX`; earlier entry-test traffic could therefore increment shared development route-cache counters despite isolated databases. The entry harness now uses a test-only router that isolates cache, sessions and logs under its own `.tools` run directory. Its 37 checks passed again. No live counters were cleared or reset, and no application cache/security configuration was changed.

## Delivery-mode and UI follow-up

The tunnel launcher deliberately supplies `RESIDENT_SMS_DRIVER=mock`, real SMS false, and operator confirmation false to its dedicated port-8003 process, overriding the ordinary central `.env` TextBee selection. This remains unchanged. Its one-use grant is consumed; it does not enable persistent TextBee mode. Without a fresh eligible grant, the login flow creates development-only mock challenges. The retained 0036 login at 20:42:47 has no TextBee submission reservation; its mailbox entry has since been cleaned up. The legacy challenge state `sent` means the transport call completed, including mock transport; it is not carrier evidence.

Changes:

- OTP responses explicitly identify mock/development-only delivery. The UI explains that countdown expiry is independent of SMS delivery and masks the destination to its final four digits.
- Operator-scoped real responses report TextBee `queued` or `submitted` acceptance; neither is labeled sent/delivered. Normal real-login responses remain eligibility-neutral (`requested`) to preserve account privacy. Provider-confirmed sent and delivered statuses have distinct presentation, but no status polling or delivery evidence is fabricated.
- Editing details clears stale delivery notices. The request timeout now allows 20 seconds for the bounded preflight/submission path instead of aborting after 10; no retries are added. Returned expiry uses the remaining lifetime of the original five-minute challenge; backend expiration is unchanged.
- No unrestricted SMS mode, new grant, account change, balance change, or security/limit relaxation was introduced.

Tests: central **51 tests / 327 assertions**, isolated entry **39 checks**, delivery-text/masking **4 checks**, intercepted mobile UI **5 scenarios**, and portal build passed. The browser scenarios use intercepted responses and an unreachable backend target, with no live database/throttle access.

Latest readiness snapshot for this follow-up: **READY for a newly authorized supervised single-SMS attempt**, `authenticated_device_connected`, heartbeat age **519 seconds**, unchanged limit **2,100 seconds**, Wi-Fi reported. Recipient 0036 is allowlisted; OTP phone usage **4/5 hourly**, cooldown zero, no minute-level block; sending budgets remain **0/20 hourly, 5/20 daily**. Readiness is a snapshot, not delivery confirmation. The original grant remains consumed; no real SMS was armed or sent.
