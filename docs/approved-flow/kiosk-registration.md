# Kiosk account creation

The idle screen now has **New user? Create account**, also available in Filipino. Registration happens before a bottle session starts, leaving the approved recycling sequence intact.

Residents enter a full name and Philippine mobile number, explicitly request an SMS verification code, and enter its six digits. The existing resident OTP service creates the account with **pending** status. SMS verification does not approve residency or award points. After approval, the resident uses the phone QR flow to recycle.

The existing automatic keyboard opens for names; the numeric keypad opens for phone numbers and OTP codes. Backspace, Clear, Shift, Space and Done are retained. The focused input scrolls above the keyboard immediately. Disabled fields cannot be edited through custom keys while a request is running.

The form clears personal fields after successful creation, on Back, and after two minutes of inactivity. Confirmation returns to idle after 20 seconds. There is no browser storage of registration data and no resident login/session cookie on the shared kiosk.

## Backend integration

- The kiosk uses the existing machine-local credential proxy at `/local-api`.
- Device-authenticated `POST /api/v1/registration/otp/request` and `/verify` forward through `CentralClient` to the corresponding `/device-api/registration/otp/` endpoints.
- `KioskRegistration` validates kiosk-only payloads and delegates to the existing `ResidentOtp::request` and `verify`. It is an adapter, not a second OTP/account implementation.
- Challenges are bound to both the authenticated device and a random registration attempt. Expiry, cooldown, failed-attempt limits, duplicate-account protections and single-use verification remain in the existing OTP service.
- The response confirms only creation and pending status. It contains no resident token, login cookie, balance or personal profile. No accounts, points or transactions are deleted or automatically approved.
- Registration is blocked while a device has an unresolved recycling session. SMS requests are never automatically retried; an uncertain request enforces a client cooldown before another explicit attempt.
- The Local API retains idempotent request handling. No schema migration is required for this feature.

## Live OTP configuration

The original generic error was caused by missing central connection settings. The local kiosk is now connected to the existing resident API on the same computer through authenticated loopback registration. Its existing device UUID was enrolled, and the new central credential is stored privately outside the web directory. The resident database and environment files were backed up privately before enrollment. Existing TextBee credentials and APP_KEY values were preserved. No live SMS was sent during the fix.

The same-machine profile uses these local API settings, with the provisioned UUID and private token file:

```dotenv
KIOSK_REGISTRATION_ENABLED=true
CENTRAL_SYNC_ENABLED=false
CENTRAL_DRIVER=resident-loopback
CENTRAL_API_URL=http://127.0.0.1:8002/device-api
CENTRAL_DEVICE_ID=<existing-kiosk-device-uuid>
CENTRAL_DEVICE_TOKEN_FILE=<absolute-private-token-file>
```

`resident-loopback` only accepts exact IPv4 loopback URLs and OTP registration paths in local/testing environments. It cannot submit transactions or link QR sessions. Enabling registration does not enable reward synchronization. This private same-computer transport does not change HTTPS requirements for public phone QR links or remote APIs. The central process must continue listening on `127.0.0.1`, with `RESIDENT_REMOTE_DEVICE_API=true` and device authentication enabled.

Use the existing deployment procedure in `docs/prototype-integration.md` for an approved HTTPS central endpoint and a registered device. Configure the machine's Local API using actual provisioned values:

```dotenv
KIOSK_REGISTRATION_ENABLED=true
CENTRAL_SYNC_ENABLED=false
CENTRAL_DRIVER=resident-https-mock
CENTRAL_API_URL=https://<approved-resident-host>/device-api
CENTRAL_DEVICE_ID=<existing-kiosk-device-uuid>
CENTRAL_DEVICE_TOKEN_FILE=<absolute-private-token-file>
```

Enable `RESIDENT_REMOTE_DEVICE_API=true` in the central environment after the existing hosting/credential review. The central environment continues to select the existing SMS driver and its approved recipient/budget settings. A number outside the current TextBee allowlist will not receive a real OTP. Do not copy the API key into frontend code or a `VITE_` variable, disable TLS, or expose the kiosk/local API/gateway publicly.

Enable the separate `CENTRAL_SYNC_ENABLED` flag only when the existing synchronization deployment is configured and reviewed. Registration alone does not require it.

For isolated development tests, the existing `resident-mock` central driver is supported. Those processes must share their isolated resident database, application key and explicit mock SMS configuration, as the resident integration harness already does. This profile is not an instruction to copy live secrets or replace application keys.

## Verification

- Kiosk unit suite: 72 tests passed, including account creation, privacy timeout, phone validation, configuration-error handling and no automatic resend after an uncertain SMS request.
- Local Laravel suite: 43 tests and 373 assertions passed, including validation before connection checks and rejection of registration during an active recycling session.
- Central/resident suite: 46 tests and 288 assertions passed, including device authentication, private loopback transport restrictions, malformed payload rejection, incorrect attempt binding/code, OTP replay rejection, pending-account creation and no shared kiosk login cookie.
- Resident integration suite: all 3 tests passed. The new kiosk test registers residents with mock OTP at 1920×1080, 1366×768 and 1280×800, exercises both keyboards and checks that registration data is cleared. Existing resident registration/phone linking/rewards and portal-layout tests also pass.
- Both frontend builds and kiosk ESLint passed. Changed PHP files were checked with Pint.
- The registration browser test also passed with real HTTP between isolated kiosk and central servers, mock SMS, and reward synchronization disabled. The live kiosk proxy was checked using a blank phone and nonexistent verification challenge: both returned validation errors without requesting an SMS.

Registration and OTP screenshots are in `docs/approved-flow/screenshots/registration-*.png`. They contain only isolated test details and temporary mock codes.
