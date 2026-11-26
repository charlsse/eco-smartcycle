# Resident Portal and machine separation

Implemented 2026-11-08. The resident account and QR integration is an **isolated development authority**, not a production identity or rewards service.

## Boundaries and reuse

| Surface | Entry point | Access and data |
| --- | --- | --- |
| Public website | `apps/resident-portal/dist` | Separate React application. Landing, registration/sign-in, profile, dashboard, history, Eco-Points, rewards and account-linking confirmation. No kiosk imports or controls. |
| Resident API | `apps/central-api/public/index.php` | Separate Laravel route tables, environment, cookies, caches and storage; reuses the existing locked Laravel runtime and shared service classes. Browser access uses `/resident-api/*`; prototype `/device-api/*` routes have a separate device-authentication boundary and activation gate. |
| Physical kiosk | `apps/kiosk/dist`, loopback host | Existing UI, horizontal carousel, session controller, state machine and authenticated local API. Development QR linking is opt-in; production simulation remains disabled. |
| Machine services | `apps/local-api`, Python gateway | Existing device authorization, gateway, SQLite operational evidence, outbox and safe reset rules. No inbound public connection. |

The new `ResidentAuthority` uses a separate explicitly configured SQLite development database, with no seeded residents, points, rewards or inventory. It is never the kiosk database or the Phase 7 mock-authority database. The resident browser route table has no machine-control or transaction-ingestion routes. Separate device routes are described in [prototype integration](../prototype-integration.md); they reject browser requests and are disabled unless explicitly configured. The source-checkout `.htaccess` denies accidental XAMPP access to source, credentials and databases. Dedicated hosting roots must point only at the intended frontend build.

## Authentication and records

The mobile authentication extension supersedes the original email registration/login. See [mobile authentication](../deployment/mobile-authentication.md) for OTP limits, session binding, non-destructive legacy migration, two-step mobile changes and the disabled real-SMS boundary. Password hashes remain only for explicit legacy migration; ordinary registration and sign-in use mobile verification. No transaction or resident ID is replaced.

Successful mobile OTP registration creates a pending account. A trusted development CLI can approve it for integration testing; this is not identity verification. Authentication rotates the session ID, logout invalidates it and renews the CSRF token. Session cookies are HttpOnly, host-only and SameSite Strict in the supplied configuration; HTTPS production also requires Secure. Writes require the exact configured Origin plus Laravel request-forgery protection. OTP requests, verification, claims and redemption attempts are rate-limited. No wildcard CORS or browser device credential is supplied. Password hashes remain only for legacy account migration.

Every account/history lookup derives ownership from the server session. Name can be edited through the profile endpoint; mobile changes require current-number reauthentication followed by verification of the new number. Unknown fields cannot alter account status, points or ledger records. Transactions retain separate pending, confirmed and rejected values; the UI also defines an expired status for a future authoritative expiry policy. History returns the newest 100 records; no records are deleted by this limit. Audit events record registration, approval, device enrollment, linking and receipt decisions without passwords or tokens.

Rewards return an empty server-provided catalog and history. Every redemption POST is rejected server-side, including repeats, foreign identifiers and insufficient-balance requests. There are no real debit, inventory or conversion rules to invent. Atomic stock/debit/redemption processing must be implemented and tested after those rules are approved.

## QR and synchronization

1. With `CENTRAL_DRIVER=resident-mock`, a device-authorized local POST `/api/v1/links` requests a 120-second link. The server holds a registered central credential. The frontend receives a random 256-bit, single-use token in a portal URL fragment, never a permanent credential. The authority stores only its hash; the local idempotency response cache retains the short-lived response until normal operational retention.
2. The kiosk renders the QR locally with `qrcode`; tokens are never sent to an external image service. The portal reads the fragment into memory and removes it from the address bar. Reloading an unclaimed link requires a new scan. No token enters access-log query strings, localStorage or analytics.
3. A signed-in, development-approved resident explicitly claims the link. A SQLite `BEGIN IMMEDIATE` transaction enforces expiry and single use. Another claim, another device, cancellation or a refreshed QR cannot reuse it.
4. The kiosk polls through its authorized local proxy. Activation binds the fixed kiosk session ID to the resident and a ten-minute development admission window. An existing unresolved local operation blocks a new link. Repeated activation can resume the same active session but cannot resurrect a completed session.
5. The existing local state machine must validate measurement, eligibility, gate and deposit events before creating an immutable transaction and outbox entry. The resident browser cannot supply weight, points or acceptance events.
6. The existing sync worker sends its frozen Phase 7 proposal through the new explicitly named in-process `resident-mock` adapter. Device, session, resident, event, time-window and operation correlation are checked; operation and event IDs are independently unique. Pending records persist with null points. Only an explicit configured mock-authority decision produces a `source: mock-central` receipt. Replays return the same receipt and never credit twice; changed payloads conflict.
7. The resident dashboard reads the same development ledger. A configured test rate is calculated by the authority, never accepted from the browser or copied from the local proposed rate. CLI synchronization updates the ledger; refresh shows the result.

The in-process adapter intentionally shares a private file only on the development workstation, like the existing Phase 7 adapter. It is **not a network deployment strategy**. The public browser never reads that file or calls localhost machine services. Real remote synchronization must use a reviewed outbound HTTPS adapter. There is no direct public-to-kiosk inbound connection.

## Deliberate production migration

Keep Phase 7 fixtures and receipts unchanged; never convert `mock_confirmed` into real confirmation. Production requires an approved resident verification/recovery process, central transactional database and ledger, registered/revocable device credentials, network ingestion/provenance validation, HTTPS session configuration, finalized admission/offline policy and reward rules. Migrate schema and contracts under a new production source/version, with explicit reconciliation and no import of fictional balances. Replace the in-process development transport with outbound authenticated HTTPS. Bind the public runtime only to resident routes; expose machine ingestion only with separate device authorization. Production currently fails closed, including QR linking and redemption. No real hardware, serial or motor restrictions were relaxed.

Session/CSRF implementation follows the installed Laravel 13 runtime and its [session guidance](https://laravel.com/framework/docs/session) and [request-forgery protection](https://laravel.com/framework/docs/csrf).
