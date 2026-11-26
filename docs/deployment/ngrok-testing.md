s# Supervised resident HTTPS testing

## Approved boundary

Cloudflare is now the preferred comparison workflow; see [Cloudflare testing](cloudflare-testing.md). This ngrok launcher remains a fallback. Use `npm.cmd run stop:resident:tunnel` before switching; both providers share one exclusive launcher lock.

Assigned URL: **https://skid-porridge-snoring.ngrok-free.dev**. No alternative domain is selected automatically.

```
phone -> ngrok HTTPS -> 127.0.0.1:8085 (scripts/resident-entry.mjs)
                        |-> apps/resident-portal/dist (built assets only)
                        `-> approved /resident-api routes -> 127.0.0.1:8003
kiosk 127.0.0.1:5173 -> local API 127.0.0.1:8000 -> private /device-api on 8003
```

The ordinary Resident Portal Vite server (5174) and Resident API (8002) remain private and can continue their existing local workflow. The dedicated 8003 process uses the existing resident database and APP_KEY; it does not install, migrate, seed, approve accounts, or change existing SMS credentials. Session cookies use a separate name to avoid collisions with normal development sessions.

The public entry accepts the exact configured Host; API writes additionally require exact Origin and JSON. Laravel retains sessions, CSRF validation, account ownership and eligibility checks. Only loopback proxy scheme/host metadata is trusted; the entry replaces incoming forwarded headers and drops Authorization, device credentials, and client-provided forwarding metadata. It does not forward Sec-Fetch-Site, so Laravel requires the existing session CSRF token for writes. Cookies are Secure, HttpOnly, host-only, SameSite=Lax (compatible with arriving from a phone QR). No CORS or CSRF exemptions are added.

The entry serves only known resident SPA pages, hashed built asset filenames, and the method-specific resident API allowlist. Unknown paths, dotfiles, traversal, source maps, Vite tooling, /device-api, /local-api, /api/v1, hardware paths and source files return 404. Asset real paths must stay inside the resident build directory. The proxy has a 16 KiB API body limit, bounded timeouts, no upstream redirects, restrictive response headers, and no request-body logging. All listeners created by this workflow bind to IPv4 loopback. No firewall or Windows startup changes are installed.

## Start

Authenticate ngrok locally with the existing account, following official ngrok instructions. Never paste tokens in chat or store them in the repository. On this Windows Store installation the CLI resolves its account configuration through MSIX virtualization; do not copy the token into a second config to work around that.

From the repository root:

```powershell
npm.cmd run dev:resident:tunnel
```

`SMARTCYCLE_PHP` and `SMARTCYCLE_NGROK` may select existing official executables if necessary. The launcher locates the Windows Store ngrok package and reuses its existing account configuration unchanged. It runs `ngrok http http://127.0.0.1:8085 --inspect=false` with no hostname, custom-domain, named-endpoint or extra configuration arguments.

The launcher refuses duplicate launchers, existing ngrok processes and occupied agent/entry ports; it never kills an unrelated process. A stale lock must be reviewed using the recovery steps below. It builds the portal, starts the private secure backend and restricted entry, and verifies frontend/API readiness and blocked routes **before** launching ngrok. It reads the actual HTTPS URL from the loopback ngrok Agent API and requires an exact match to `https://skid-porridge-snoring.ngrok-free.dev`. Public cookie/session and route checks must pass before kiosk settings change. Healthy ordinary services are reused by `scripts/dev-local.mjs`.

During a successful run, the launcher temporarily sets local API central sync to the authenticated **mock resident** authority on private port 8003, with an explicit `CENTRAL_RESIDENT_LOOPBACK_ENABLED=true` opt-in for the existing device contract. Unknown paths are not forwarded. This does not enable hardware transport or production rewards. The dedicated backend forces mock SMS and pending mock confirmations. It does not grant points or approve residents automatically.

It temporarily sets kiosk `VITE_RESIDENT_PORTAL_URL` to the verified HTTPS origin. Vite normally reloads on environment changes; refresh the kiosk when prompted. If serving a prebuilt kiosk elsewhere, rebuild/restart that private kiosk deployment using the same origin. The backend-generated, short-lived session QR uses `RESIDENT_ORIGIN` from the dedicated secure backend. Tokens remain in URL fragments; existing single-use, expiry, cancellation, binding, device authentication and replay checks remain unchanged.

## Mock SMS and device flow

No real SMS is enabled by the tunnel workflow. For supervised mock OTP retrieval, use the existing `resident:mock-otp <challenge-id>` command from `apps/central-api` with `RESIDENT_SMS_DRIVER=mock` in that CLI process and the existing database/key. Do not print codes into shared logs. Normal process-local overrides end when that shell/process ends.

Existing pending residents may sign in, but cannot link to a recycling session until the existing authorized development eligibility process has been completed. This workflow does not promote accounts. Mock Eco-Points confirmation still requires the established explicit test configuration/worker; the default tunnel profile leaves transactions pending. Automated isolated tests exercise confirmation with a fictional rate and database.

Operational order remains initialization -> detection -> measurement -> validation -> session QR -> resident authentication -> gate simulation -> durable transaction -> device authentication -> duplicate check -> central confirmation -> standby. The bottle screen displays the authenticated resident's name and confirmed balance; only centrally confirmed session transactions add earned points to the displayed balance. Proposed/pending amounts are not credited. Personal display is hidden when session reset starts.

## Stop and recover

Press **Ctrl+C** in the launcher terminal. It stops only its owned process trees, closes the entry, removes its lock, and restores environment files only if they still match the launcher's temporary version. Pre-existing healthy services remain running. Private recovery copies are under ignored `.tools/resident-tunnel/`; these may contain existing credentials and must not be published.

After a forced process termination, first stop the specific owned ngrok/backend/entry processes after checking their identities. Compare and restore environment files from the private backup copies if needed. Remove `.tools/resident-tunnel/launcher.lock` only after confirming its recorded PID no longer runs. Never kill unrelated processes or clear the resident database. Verify the public URL no longer reaches the application after stopping ngrok; an ngrok offline/error page may remain at the assigned domain.

## Verification

```powershell
npm.cmd run build:all
npm.cmd run test:resident:entry
npm.cmd run test:resident:integration
npm.cmd test
```

The entry test creates an isolated resident SQLite database/key and uses mock OTPs against real Laravel. It covers Secure/HttpOnly/host-only cookies, CSRF rejection, foreign Origin rejection, registration and OTP verification, logout, authenticated/unauthenticated access, invalid claims, path/Host restrictions. Existing backend/browser suites cover linking, expiry/replay/cancellation, account isolation, durable mock deposits and confirmation. Public probes in the launcher are read-only and never request OTPs or hardware operations. A real phone test is a separate manual acceptance step; no automated browser result establishes smartphone success.

## Observed status — 2026-11-11 (Asia/Manila)

- Official installed CLI: `3.39.11-msix-stable`; existing config validates and authenticates a Free account.
- The earlier hostname contained a spelling error (`ponridge`). Explicit domain/named-endpoint configuration has been removed; automatic account development-domain selection is used instead.
- No alternate domain, token, account or plan is selected or changed. If ngrok returns a different HTTPS hostname, startup stops before changing the kiosk configuration.
- Corrected launcher successfully started the resident-only entry before ngrok and discovered the approved HTTPS URL automatically. Public session/cookie and private-route startup checks passed. The tunnel is available while the launcher remains running.
- Additional live HTTPS verification: 17 checks passed, covering portal/login/register/link pages, session and secure-cookie flags, CSRF and foreign-Origin rejection, and blocked private/source/diagnostic routes. No OTP or hardware operations were requested.
- A second launch was safely refused by the existing launcher lock; the original tunnel was preserved.
- Local entry security tests: 30 passed. Central backend: 47 tests passed. Local backend: 44 tests passed, including the private-loopback opt-in restriction test. Kiosk: 77 tests passed. Both frontend builds passed; the three resident browser integration checks passed. Real smartphone scanning remains unverified. The successful live tunnel has been left running for supervised testing.

Official references: [HTTPS endpoints and assigned development domains](https://ngrok.com/docs/gateway/endpoints/http).
