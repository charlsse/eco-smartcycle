# Resident mobile authentication

Update: disabled Twilio and TextBee adapters and recipient-restricted commissioning profiles are available. See [prototype integration](../prototype-integration.md). No real SMS has been sent or verified.

The resident frontend uses Philippine mobile numbers and six-digit OTPs. General email/password login and registration routes have been removed. Existing resident IDs, email/password hashes, transaction ownership and balances remain intact. The only email/password form is the explicit **Move an existing email account** workflow, which requires both the existing password and proof of control of an unused mobile number. It never merges accounts by name or phone claims.

## Existing installations

Back up the private resident database using SQLite's backup facility or `VACUUM INTO` before upgrading. Preserve APP_KEY: it protects OTP verification hashes and encrypted mock deliveries. From `apps/central-api`, run:

```powershell
../../.tools/php/php.exe artisan resident:migrate-mobile
```

This repeatable, transactional migration adds nullable `mobile` and `mobile_verified_at` columns, a unique mobile index, and OTP tables. No account is assigned a mobile number automatically. New installations use `resident:install`; never reinstall or reset an existing database. The current workstation was backed up and migrated in place. No normal account fixtures were created.

Accepted formats are `09XXXXXXXXX`, `639XXXXXXXXX`, and `+639XXXXXXXXX`, stored as `+639XXXXXXXXX`. SMS verification proves number possession only. New accounts remain `pending`; existing development approval requirements for QR linking are unchanged. The trusted development approval command accepts an E.164 number or legacy email:

```powershell
../../.tools/php/php.exe artisan resident:approve-development +639XXXXXXXXX
```

## Local mock delivery

Keep these server-only settings (also the defaults):

```dotenv
RESIDENT_SMS_DRIVER=mock
RESIDENT_SMS_REAL_ENABLED=false
```

No SMS is sent. In the browser, submit the mobile form and obtain `challengeId` from the `/resident-api/otp/request` response in local developer tools. From the private service account's terminal, retrieve that active mock code:

```powershell
../../.tools/php/php.exe artisan resident:mock-otp <challenge-id>
```

This command requires CLI execution, local/testing environment, access to the private database and APP_KEY, and the mock driver. There is no HTTP code-retrieval route. Do not share codes or terminal output. Codes are absent from API responses and frontend bundles. The development mailbox stores encrypted codes; the challenge stores only a keyed HMAC. Used/replaced/locked mailbox entries are removed, and expired mailbox entries are pruned on subsequent requests. Restrict filesystem access and include these tables in private data-retention planning.

Use fictional identities only. `npm.cmd run test:resident:integration` provisions isolated databases and retrieves codes through this CLI; it never sends SMS or inserts accounts into the normal database. Its test-only cooldown helper modifies only its isolated database; no bypass is available through application routes.

## Security and account changes

- Codes expire after five minutes, allow five incorrect verification attempts, and are consumed atomically. Issuing a replacement invalidates previous challenges for that number. Challenges are bound to the requesting session, purpose and authenticated actor, where applicable.
- A number can request once per 60 seconds and five times per hour. The database also limits requests to 20 per IP per hour and five per authenticated actor per hour. Migration attempts are limited to five per legacy email per hour. Route limits additionally apply to request and verification endpoints. These bounds are enforced server-side, including across application restarts through database/file-cache persistence.
- Invalid or unknown login and duplicate registration requests receive the same eligibility message. No account is created until verification succeeds. Suspended accounts cannot authenticate.
- Successful authentication regenerates the session ID and CSRF token. Existing HttpOnly/SameSite cookies, exact Origin checks, ownership authorization and logout remain. Production requires HTTPS/Secure cookies as documented previously.
- Profile **Change mobile number** first verifies the current number, then permits a request for an unused new number within five minutes. The new number must also be verified. The resident ID and ledger are unchanged. Losing the old number requires a separately reviewed recovery process; there is no administrative shortcut in this implementation.
- Legacy email accounts migrate only with their existing password plus a new number's OTP. Missing legacy passwords or conflicting mobile ownership require operator-assisted identity recovery, which is not implemented. General email login is not retained as a fallback.
- A QR token remains in memory through inline OTP sign-in. Reloading that page still requires a fresh scan. OTP authentication never substitutes for device authorization, approval status or validated deposit evidence.

## TextBee commissioning

`ResidentSms` retains the mock driver for tests and local development, and can dispatch to the separate TextBee adapter. TextBee uses its documented HTTPS API, a fixed Android device ID, and the `x-api-key` header. Credentials and device settings belong only in the private `apps/central-api/.env`; never use a frontend `VITE_` variable. The adapter has bounded connection/total timeouts, disables redirects, does not retry, and accepts only documented one-recipient queue or immediate-dispatch responses. Provider acceptance is not proof of carrier delivery.

The adapter is disabled by default. Keep `RESIDENT_SMS_DRIVER=mock` and `RESIDENT_SMS_REAL_ENABLED=false` unless commissioning has been explicitly approved. On an existing resident database, run the additive migration once before commissioning:

```powershell
../../.tools/php/php.exe artisan resident:migrate-textbee
```

It adds only the persistent send-budget and sanitized attempt metadata table; it does not change resident, challenge, transaction or points records. New installations include the table. Configure a private API key and device ID, one to five approved Philippine E.164 recipients in `TEXTBEE_ALLOWED_RECIPIENTS`, `TEXTBEE_OPERATOR_CONFIRMED=true`, and positive hourly/daily budgets (maximum 20/hour and 100/day). The default budgets are zero, which disables sending. The device must be enabled and report a recent heartbeat; verify the SIM and SMS permissions in the TextBee Android app.

The configuration-only check performs no network request:

```powershell
../../.tools/php/php.exe artisan resident:textbee-check
```

The optional `--connect` performs one read-only device GET and sends no SMS. It distinguishes credential, permission, missing-device, offline, stale-heartbeat, TLS/network, and rate-limit failures without printing credentials or provider response bodies. Heartbeat freshness uses the interval reported by TextBee plus a five-minute grace period. A TLS failure should prompt checking that PHP's configured CA bundle exists and is readable; never disable certificate verification. A manual send is dry-run by default; an actual fixed test message requires both CLI flags, server-side operator approval, a recipient on the allowlist, a ready device, and available persistent budget:

```powershell
../../.tools/php/php.exe artisan resident:textbee-test +639XXXXXXXXX
../../.tools/php/php.exe artisan resident:textbee-test +639XXXXXXXXX --send --operator-confirmed
```

Actual TextBee sending is restricted to the local environment. Do not commission against resident accounts or enable OTP delivery until the operator has verified credentials, device registration, SIM service, recipient consent and cost limits. A queued or immediately dispatched response still does not verify delivery; inspect the provider/device status separately. The previous real submission was investigated on 2026-11-09: Android reported error 111 (RIL_MODEM_ERR), with no delivery. Real sending is disabled again. See [delivery investigation](../textbee-delivery-investigation-2026-11-09.md).

## Future generic HTTPS SMS gateway

`ResidentSms` is the reusable transport boundary. Its configurable HTTPS gateway contract sends JSON `{to, message, reference}` with a server-side Bearer token. The gateway must return a successful HTTP status and JSON `{"accepted":true}`. Acceptance means submission, not proof of delivery; authentication still requires the correct OTP. The adapter has a two-second connection timeout, five-second total timeout, no redirects and no automatic retries. Exceptions or non-acceptance invalidate the challenge and never authenticate the resident.

Future private configuration is `RESIDENT_SMS_DRIVER=https`, `RESIDENT_SMS_URL=<reviewed HTTPS gateway>`, `RESIDENT_SMS_TOKEN=<private credential>` and explicit `RESIDENT_SMS_REAL_ENABLED=true`. The transport additionally requires a production environment. **Do not enable these now:** the current resident authority deliberately rejects production deployments. A named vendor's adapter/contract, credentials, sender registration, Philippine delivery behavior, outage handling, consent, cost controls and deployment security must be reviewed before real activation. This generic transport remains uncommissioned; TextBee evidence is described separately above. Keep mock OTP retrieval unavailable in production.

The service ports and loopback-only machine boundaries are unchanged: portal 5174, resident API 8002, kiosk 5173, local API 8000. Start missing local services with `node scripts/dev-local.mjs` from the repository root.

## Read-only TextBee status

From the repository root, run `.tools/php/php.exe apps/central-api/artisan resident:textbee-status` for local metadata. Add `--connect` to GET the existing batch and device; optionally select `--reference=<existing UUID>`. This CLI-only command opens SQLite read-only, masks destinations, and never sends, retries, resets budgets or reactivates OTPs. It works with mock SMS selected and real delivery disabled. Missing evidence stays unknown; batch completion does not prove delivery.

Keep `RESIDENT_SMS_DRIVER=mock` and `RESIDENT_SMS_REAL_ENABLED=false`. Preserve private `TEXTBEE_API_KEY=<existing key>` and `TEXTBEE_DEVICE_ID=<registered device>`. Confirm `TEXTBEE_ALLOWED_RECIPIENTS=<approved E.164 destination>` with the operator before any future activation. The current hourly/daily budgets remain one each; failed attempts consume them. Do not increase budgets, delete attempts, enable real delivery or send another SMS without explicit authorization. Follow the [phone-side investigation and next-test prerequisites](../textbee-delivery-investigation-2026-11-09.md).