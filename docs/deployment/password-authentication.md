# Mobile number and password authentication

Implemented in the existing Central API, Local API adapter, Resident Portal and kiosk. The resident authority's existing local/development admission restrictions remain in place.

## Behavior and endpoints

- `POST /resident-api/login`: Philippine mobile number, password, optional boolean `remember`. No SMS on successful password login. Five attempts per number per 15 minutes, plus route/IP throttles. Generic credential errors; only enrolled accounts with verified numbers and a nonsuspended status qualify.
- `POST /resident-api/otp/request`: `register`, `enroll`, `reset`, `migrate`, `reauth`, or `change`. The old `login` purpose is rejected. Registration requires password and password_confirmation. Duplicate registration and unavailable recovery targets return the same generic challenge shape without a message to an ineligible target.
- `POST /resident-api/otp/verify`: registration returns `registered: true` without authenticating; enrollment/reset returns `passwordRequired: true` and grants a browser-session-bound, single-use password operation for five minutes. Authenticated number changes retain their previous behavior.
- `POST /resident-api/password`: password plus confirmation, requiring the verified recovery grant. Replaces the hash, invalidates account recovery challenges and all server authentication records, invalidates the browser session, and requires a fresh password login.
- `/resident-api/session`, protected routes and logout now consult/revoke server authentication records. Old OTP-only sessions have no authentication record and must sign in again.
- Device `/registration/otp/request` requires password and confirmation. Device verification still returns only `{created:true,status:pending}` and never signs in the kiosk. Registration-success QR and recycling-session QR remain separate.
- Public entry allowlist now includes only the additional `login` and `password` POST routes. Origin, CSRF and private-route restrictions remain.

## Passwords and recovery

Minimum 12 characters; passphrases and spaces are allowed. No composition requirements. Passwords are hashed using Laravel's Argon2id driver when available. The fallback is Laravel bcrypt with an explicit 72-byte limit, avoiding silent truncation. Login verifies either stored format. A local common-password blocklist runs first; a padded Pwned Passwords range lookup sends only the first five SHA-1 characters. A breached password is rejected. Network failure leaves local policy in effect; it does not block SMS recovery indefinitely.

Existing residents select **Set Up Password**, enter their existing mobile number, verify the TextBee code and create a password. IDs, points and transaction history are retained. No default password is generated. **Forgot Password** follows the same proof-of-number flow and revokes all current login records. Existing email accounts may still migrate with their original credentials and mobile verification, then select Set Up Password.

Outside automated testing, OTP requests require the configured real TextBee transport and its existing enablement gates. No mock delivery fallback is used. Existing five-minute codes, five verification attempts, resend cooldowns, number/IP/account budgets, TextBee budgets and real-submission verification checks remain.

## Remember Me

`RESIDENT_REMEMBER_DAYS=30` sets an absolute lifetime. A random selector and 256-bit secret are stored in an encrypted, Secure, HttpOnly, SameSite=Lax cookie scoped to `/resident-api`. Only a SHA-256 secret digest is stored server-side. Restoration into a new browser session consumes the old record and rotates the credential atomically, retaining the original expiry. Logout revokes the current record and cookie; password recovery revokes all records for that account.

Unchecked logins get a server record capped by SESSION_LIFETIME, no persistent authentication secret, and a browser-session cookie. Normal session cookies are HttpOnly and forced Secure for HTTPS requests. Remember Me is never offered on the kiosk. No credentials are placed in localStorage. Kiosk passwords are masked, autofill is disabled, and password fields clear as soon as an OTP request succeeds. Resending requires reentering registration details. Cancellation, completion and inactivity unmount the form. Browser password saving should also be disabled in the managed public-kiosk browser profile; HTML autocomplete hints cannot override every password manager.

## Database and deployment

The repeatable additive migration creates four structures in the existing resident SQLite database:

- `resident_passwords`: records explicit password enrollment; existing random OTP-era hashes never become usable credentials.
- `registration_passwords`: pending password hashes bound to OTP challenge IDs, removed after verification/replacement and expired-challenge cleanup on later requests.
- `resident_auth`: revocable ordinary and persistent authentication records.
- `resident_auth_resident` index.

The active private database was backed up to `.tools/resident-before-passwords-20261112-015349.sqlite`, then migrated. SHA-256 comparisons confirmed that resident and transaction rows were unchanged. No accounts or databases were recreated. The backup contains private account data and must remain outside any published directory.

For another existing deployment, from the repository root in PowerShell:

```powershell
# Use the project's PHP 8.5 runtime, not XAMPP's default PHP 8.2.
.tools/php/php.exe apps/central-api/artisan resident:migrate-mobile
.tools/php/php.exe apps/central-api/artisan resident:migrate-passwords
npm.cmd run build:all
```

No further migration is needed for this workspace's active database. The current Node entry process caches its route allowlist. Its updated login/password routes take effect when that process is next restarted. The Cloudflare launcher currently owns that process and its tunnel together, so no active launcher/tunnel was restarted during implementation. Schedule the launcher restart separately; do not run a second launcher alongside the current one. Existing `npm.cmd run dev:resident:cloudflare` remains the startup command for a stopped deployment and keeps the portal on port 8085. TextBee readiness, recipient permissions, budgets and HTTPS configuration must already be valid. No live SMS was sent.

## Files changed

Backend:

- `apps/local-api/app/Services/ResidentPasswords.php` (new)
- `apps/local-api/app/Services/ResidentOtp.php`
- `apps/local-api/app/Services/KioskRegistration.php`
- `apps/local-api/app/Http/Controllers/ResidentController.php`
- `apps/local-api/app/Http/Middleware/ResidentBoundary.php`
- `apps/local-api/config/resident.php`
- `apps/central-api/routes.php`
- `apps/central-api/console.php`
- `apps/central-api/mobile-schema.sql`
- `apps/central-api/.env.example`

Frontend:

- `apps/resident-portal/src/MobileAuth.tsx`
- `apps/resident-portal/src/styles.css`
- `apps/kiosk/src/screens/CreateAccount.tsx`
- Rebuilt both applications' `dist` output; refreshed browser screenshots under `docs/resident-portal/screenshots` and `docs/approved-flow/screenshots`.

Entry, verification and documentation:

- `scripts/resident-entry.mjs`
- `scripts/isolated-laravel-router.mjs`
- `scripts/test-resident.mjs`
- `scripts/test-resident-entry.mjs`
- `apps/central-api/tests/ResidentPasswordTest.php` (new)
- `apps/central-api/tests/ResidentOtpTest.php`
- `apps/central-api/tests/ResidentApiTest.php`
- `apps/central-api/tests/PrototypeIntegrationTest.php`
- `apps/local-api/tests/Feature/ApprovedFlowTest.php`
- `apps/kiosk/src/screens/CreateAccount.test.tsx`
- `tests/resident-browser/password.spec.ts` (new)
- `tests/resident-browser/kiosk-registration.spec.ts`
- `tests/resident-browser/portal.spec.ts`
- `docs/deployment/password-authentication.md` (this report)

Temporary migration helper and isolated test artifacts are under `.tools`. Test databases, SMS doubles, sessions, logs and route counters are isolated from the active private database. Automated TextBee tests use HTTP fakes; browser tests bind a non-delivering SMS double only in generated test routers.

## Executed verification

Final results:

| Check | Result |
| --- | --- |
| Central API PHPUnit | 68 passed, 427 assertions |
| Local API `artisan test` | 44 passed, 379 assertions |
| Kiosk Vitest | 84 passed, 15 files |
| Resident/kiosk Playwright integration | 4 passed, including QR, deposit, points confirmation, kiosk cleanup and browser restart |
| Resident public-entry integration | 38 passed, including CSRF, Origin, HTTPS cookie flags and private routes |
| Cloudflare entry tests | 2 passed |
| Both frontend production builds/type checks | Passed |
| Kiosk/contracts ESLint | Passed |
| Pint on all edited PHP files | Passed |
| Repository-wide Pint | Failed on pre-existing formatting in `apps/local-api/app/Services/SupervisedLoginSms.php` and `apps/local-api/tests/Feature/GatewayBridgeTest.php`; these files were not modified |

Earlier obsolete OTP-login expectations and new browser-fixture timing issues were corrected, then the relevant suites reran successfully. Browser cases now isolate their route-counter cache so the combined suite does not consume another case's per-minute budget. Production rate limits remain unchanged. No functional test failures remain in the final listed runs.

Useful verification commands from the repository root:

```powershell
.tools/php/php.exe apps/local-api/vendor/phpunit/phpunit/phpunit -c apps/central-api/phpunit.xml
# Run from apps/local-api:
../../.tools/php/php.exe artisan test
# Run from repository root:
npm.cmd test
npm.cmd run lint
npm.cmd run build:all
node scripts/test-resident.mjs
node scripts/test-resident-entry.mjs
node --test scripts/test-cloudflare-entry.mjs
```
