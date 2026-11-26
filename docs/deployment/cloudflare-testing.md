# Cloudflare Quick Tunnel — supervised Resident Portal testing

## Start and stop

From `C:\xampp\htdocs\SmartCycle`:

```powershell
npm.cmd run dev:resident:cloudflare
npm.cmd run stop:resident:tunnel
```

Keep the launcher running. Ctrl+C also stops it. No persistent services, startup tasks, public firewall rules, DNS records, provider credentials, or ngrok account settings are changed.

The installed official client is `cloudflared 2026.10.7`. The launcher uses PATH or the Windows installation directory; `SMARTCYCLE_CLOUDFLARED` may select another existing official executable. It reuses `scripts/resident-entry.mjs` and the existing Resident Portal build. Startup does not rebuild the frontend; after source changes run `npm.cmd run build:resident` first.

## Restricted entry and dynamic origin

```
phone -> Cloudflare HTTPS -> 127.0.0.1:8085 resident-only entry
                              |-> apps/resident-portal/dist
                              `-> approved /resident-api routes -> 127.0.0.1:8003
kiosk 127.0.0.1:5173 -> Local API 127.0.0.1:8000 -> authenticated private /device-api
```

The entry starts in a closed bootstrap state, permitting only a direct loopback readiness probe. Public pages/API routes remain closed. After verifying entry readiness, the launcher starts:

```powershell
cloudflared tunnel --url http://127.0.0.1:8085 --no-autoupdate --metrics 127.0.0.1:20246 --management-diagnostics=false
```

No hostname or credentials are supplied. The generated HTTPS origin is parsed from agent output, cross-checked against the private `/quicktunnel` status, and accepted only after agent `/ready` succeeds. The central backend then starts on loopback with that exact origin; the entry activates once. Origin changes require a restart. No example `trycloudflare.com` hostname is hardcoded in startup.

Exact Host/Origin checks, JSON/body limits, Laravel CSRF, resident ownership, session protection and throttles remain enabled. The entry replaces forwarded scheme/host metadata and drops client-supplied device credentials and forwarding metadata; only the loopback reverse proxy is trusted. Cookies are Secure, HttpOnly, host-only, SameSite=Lax. Only known resident pages, built assets and method-specific resident API routes are allowed. Kiosk, `/local-api`, `/api/v1`, `/device-api`, gateway/hardware routes, source files, private databases, `.env`, `.tools`, diagnostics, metrics and bootstrap readiness are not publicly exposed.

Existing Cloudflare config files require operator review rather than automatic modification. Existing ngrok/cloudflared processes, occupied protected ports or the shared lock cause safe refusal. Unrelated processes are never killed. Healthy ordinary services are reused through `scripts/dev-local.mjs`.

## Real TextBee OTP and data safety

The dedicated port-8003 backend uses process-local settings:

```dotenv
RESIDENT_SMS_DRIVER=textbee
RESIDENT_SMS_REAL_ENABLED=true
RESIDENT_SMS_REQUIRE_REAL=true
RESIDENT_SUPERVISED_SMS_ENABLED=false
RESIDENT_MOCK_CONFIRMATION=pending
```

Credentials, device ID, allowed recipients and hourly/daily budgets stay in the private central API environment. Startup runs the read-only `resident:sms-config` configuration check before opening a tunnel and refuses missing/invalid configuration or a conflicting configuration cache. There is no mock fallback and no one-use operator grant in normal authentication. Explicit mock transports remain available only for isolated development/tests, not this public launch path.

Each eligible OTP reserves a unique attempt against persistent budgets, checks the authenticated device status (fresh heartbeat required), and submits once without redirects or retries. Offline/stale devices and failed or uncertain submission invalidate the challenge; queued/submitted responses do not claim handset delivery. Existing account-enumeration protection remains: an unknown login receives a neutral response without sending or creating a usable challenge. The existing recipient allowlist remains intentionally restrictive; numbers outside it cannot receive codes until explicitly approved for the allowlist. No limit is reset by startup.

After approving activation, stop the old tunnel and run the same startup command. A running old launcher retains its previous environment until restarted; the new Quick Tunnel URL must be used. Do not request an OTP until the authorized delivery test is ready. Automated tests use faked HTTP and temporary databases and never send SMS.

Startup does not install, migrate, seed or reset private databases, approve accounts, change IDs/balances, clear limits, or issue physical gate/motor commands. Production rewards and hardware authority remain disabled. Mock confirmations are pending by default; automated tests use fictional points and isolated databases.

## QR and operational flow

The discovered URL sets backend `APP_URL` and `RESIDENT_ORIGIN`, and temporarily sets kiosk `VITE_RESIDENT_PORTAL_URL`. The Local API's authenticated authority target temporarily uses port 8003. Both environment files are privately backed up; credentials are preserved.

Refresh the kiosk and request a new QR after every tunnel change. A process-local `RESIDENT_LINK_NOT_BEFORE` cutoff rejects claims/activations for QR tokens issued before this session. Replayed idempotency responses carrying the old origin are rejected. No old database rows are rewritten at startup. Existing 120-second expiry, single-use claims, cancellation, device/session binding, resident eligibility, replay prevention, duplicate checks and transaction integrity remain enabled. Already authenticated transaction records are not rewritten.

The sequence remains initialize -> detect -> weigh -> validate -> QR -> resident authentication -> simulated gate -> durable transaction -> device authentication -> duplicate check -> central credit/confirmation -> standby. The kiosk retains resident name/current confirmed balance and displays earned points/updated balance only after central confirmation, never for pending proposals.

## Shutdown, recovery and ngrok fallback

The stop command sends a private file-based request bound to the launcher's PID and control ID; it is not a network control endpoint. The launcher closes the entry, stops only owned process trees, restores unchanged environment files, updates status and removes its lock. Pre-existing services remain running. Files edited during a run are retained for manual reconciliation rather than overwritten. Private recovery copies are under the directory named by `.tools/resident-tunnel/status.json`; they may contain credentials and must not be published.

After forced termination, verify the lock PID, process identity and port ownership before cleanup. Restore only temporary settings from the recorded backup if needed, and remove the lock only after confirming its owner is absent. Never clear databases, limits or keys to recover startup.

Ngrok remains available:

```powershell
npm.cmd run stop:resident:tunnel
npm.cmd run dev:resident:tunnel
```

Both launchers share an exclusive lock and support managed stop. Do not run two public tunnels concurrently. The ngrok integration still selects its assigned development domain automatically, with unchanged credentials.

## Historical migration results — 2026-11-11, Asia/Manila

Historical URL at migration completion (may no longer work): **https://abstract-highest-safari-remain.trycloudflare.com**. This is an observed session URL, not a startup constant. Read the current URL from launcher output or private status after restarting.

| Check | Result |
|---|---|
| Live HTTPS pages, sessions, cookie flags, CSRF/Origin and private-route boundaries | 22 checks passed on each tested session |
| Cloudflare discovery/bootstrap/origin protections | 2 tests passed |
| Central backend | 53 tests / 336 assertions passed |
| Local API | 44 tests / 379 assertions passed |
| Kiosk unit suite | 77 passed |
| Isolated resident entry | 39 checks passed |
| Delivery text/masking and intercepted mobile UI | 4 tests and 5 scenarios passed |
| Full mock registration/QR/deposit/confirmation browser workflow | 3 passed |
| Both frontend builds, kiosk lint, targeted PHP formatting | Passed |
| Stop/restart and origin rotation | Passed; old URL returned Cloudflare HTTP 530, private listeners closed, new kiosk URL configured |

Read-only fingerprints of resident, transaction, device, OTP, TextBee-attempt, link and audit rows matched across shutdown/restart. Test-only Laravel routers isolate both APIs' file-cache counters, sessions and logs; no live limits were reset. A live desktop Chrome check at phone viewport size loaded sign-in with zero application writes. **No actual smartphone QR scan, authorized real SMS delivery or physical hardware test was performed.**

TextBee comparison: four authenticated GET probes returned HTTP 200 in **0.564–1.081 seconds**; default routing already used IPv4. Earlier ngrok-era probes also succeeded (0.798–2.304 seconds) amid intermittent timeouts. Both use the same outbound PHP/TextBee path, so the comparison does not establish a tunnel-caused failure or fix.

The Android snapshot reported enabled device/heartbeats, cellular network and in-service SIM, but heartbeat age was **2,836 seconds** (about 47 minutes), exceeding the unchanged 2,100-second limit. **Portal/mock testing: READY. Real SMS testing: NOT READY (`heartbeat_outdated`)** until a fresh check passes and new approval is given. No real SMS was sent or armed.

References: [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/), [local preview guidance](https://developers.cloudflare.com/pages/how-to/preview-with-cloudflare-tunnel/), [agent metrics/status implementation](https://github.com/cloudflare/cloudflared/blob/master/metrics/metrics.go).

## Real SMS rollout check

Read-only inspection on 2026-11-12 Manila time: four device GETs authenticated successfully (HTTP 200), but the last heartbeat was 2026-11-11 23:00:25 Manila, about 92 minutes old, outside the 35-minute readiness window. Reported cellular SIM is in service. SMS permission is not exposed by the API; battery optimization exemption is false. Open TextBee on Android, verify SMS permissions, allow background data/activity and remove battery restrictions, then send a fresh heartbeat and repeat the read-only check. No Android settings were changed remotely. Real delivery remains unverified and blocked until readiness passes and an end-to-end test is explicitly authorized.

Implementation checks for the real OTP change: central tests cover normal TextBee existing-account login, accepted queue status, stale-device and submission failures, old mock-code rejection, startup validation, budgets and duplicate references. Public frontend refuses mock responses; only the isolated integration harness uses Vite test mode with non-delivering transports. No normal startup selects that mode. No running tunnel was restarted or real SMS sent to activate this change.

First end-to-end test: obtain explicit approval to activate/restart; confirm fresh device readiness and approved recipient/budget availability; stop with `npm.cmd run stop:resident:tunnel`, start with `npm.cmd run dev:resident:cloudflare`, open the newly printed HTTPS login URL on a phone, request one code manually and enter it there. Do not resend automatically. Inspect provider batch/message status to distinguish accepted/queued, sent and delivered, then confirm the existing resident ID and balance remain unchanged after login. OTP values must remain private. Starting the launcher enables normal eligible OTP sends; it does not itself request an OTP.
