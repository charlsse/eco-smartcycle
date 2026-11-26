# Proposed central API and resident portal architecture (Phase 7)

The future central Laravel API is authoritative for accounts, identity authorization, confirmed Eco-Points, transaction history, and rewards. Local SQLite retains physical operation evidence and pending submissions. It is not an authoritative account balance store.

Phase 7 implements a **separate durable mock authority**, not an existing cloud. `MockCentralAuthority` is an in-process transport adapter with Laravel-compatible JSON response bodies and server-side authentication, validation, calculation, idempotency and receipts. Its SQLite file is separate from kiosk SQLite. The default driver makes no network requests. No duplicate Laravel application or portal screens were created. `CentralClient` also provides an HTTPS-only mock HTTP adapter, verified with Laravel HTTP fakes; no deployment URL is supplied or tested.

```mermaid
flowchart LR
  K[React kiosk] --> L[Local Laravel API]
  L --> O[(Local SQLite outbox and physical evidence)]
  W[Leased synchronization worker] --> O
  W --> C[CentralClient]
  C --> M[(Separate mock authority and receipts)]
  C -. future verified HTTPS .-> A[Central Laravel API]
  P[Future React resident portal] -. resident authentication .-> A
  A -. authoritative .-> D[(Accounts, credits, transactions, rewards)]
  L --> G[Python gateway]
  G -. locked real transport .-> E[Future ESP32]
```

## Version and contracts

`packages/contracts/src/central.ts` provides shared TypeScript domain types and a receipt parser. `schemas/v1/central-proposal.schema.json` contains JSON Schema definitions. PHP `CentralClient` and `CentralReceipt` validate authority responses; `MockCentralAuthority` validates submissions independently. This is a **proposal** for the future central API, not a claim of compatibility with unbuilt firmware/cloud services. Breaking contract changes require a new version and migration/reconciliation plan.

The current executable subset is the three adapter operations below. Paths are relative to a future versioned base URL such as `/api/v1`, not a configured cloud URL. Mock mode calls the adapter directly; these are not public routes on the local kiosk API.

| Operation | Request and response | Authorization |
| --- | --- | --- |
| `GET /readiness` | Version, mock source, authenticated deviceId, ready | Registered enabled device |
| `POST /identity/verify` | `{qr: "DEMO-001"}` → residentRef, firstName, confirmedPoints | Registered device; unknown QR rejected |
| `POST /transactions` | Immutable submission → receiptId, accepted, confirmedPoints, transaction/resident/device correlation | Registered device; `Idempotency-Key` equals transactionId |

Submissions contain version, mock source, transactionId, deviceId, sessionId, operationId, residentRef, eventId, weightGrams, eligibility, physicalConfirmed and occurredAt (Unix milliseconds). The endpoint accepts only eligible, physically confirmed deposits with valid measurements. Weight alone does not prove PET eligibility. Proposed points and client balances are **not accepted input fields**. The authority computes its configured demonstration rate. No final conversion rate is provided.

Each receipt contains `schemaVersion: central-proposal-1`, `source: mock-central`, deviceId, transactionId, residentRef, stable receiptId, accepted and confirmedPoints. Declined receipts have zero points and never populate local confirmed points. Accepted receipts are checked for exact transaction/device/resident correlation and valid bounded integer points. A receipt is not physical evidence; the local submission must already have valid deposit evidence.

The mock authority commits one receipt per transaction and independently enforces unique operation and physical event IDs. Repeated identical submissions return the original receipt even after restart or rate changes. Conflicting payloads return a conflict. Weight numbers such as `20` and `20.0` are canonicalized identically. Lost responses do not grant a second credit.

Proposed HTTP error envelope: `{error: {code, message, requestId, retryable}}`. The in-process adapter represents failures with typed `CentralFailure`; HTTP status mapping in the client never trusts an arbitrary server error message for UI display. Correlation failures, invalid receipts, auth errors and conflicts require review. Transport failures, 408, 429, 5xx and pending acknowledgments are retryable within the worker budget.

## Future shared domains (design only)

| Domain | Proposed API | Authoritative behavior and ownership |
| --- | --- | --- |
| Resident account | `GET /me` | ResidentRef, firstName, account status; resident-scoped authorization. Kiosks receive only minimal identity display data. |
| Personal QR | `POST /me/qr`, kiosk `POST /identity/verify` | Opaque, expiring, revocable verification material with replay policy. A visible QR is not a bearer grant to modify balances. Current DEMO identifiers are not production credentials. |
| Confirmed Eco-Points | `GET /me/points` | Confirmed balance and asOf timestamp from the central ledger. Pending kiosk proposals displayed separately, never added by the browser. |
| Recycling transactions | `POST /transactions`, `GET /transactions/{id}` | Device-scoped ingestion and status; unique device/transaction keys plus independent deposit evidence uniqueness. Devices cannot read another device's submissions. |
| Transaction history | `GET /me/transactions?cursor=...` | Resident-owned, cursor-paginated history. Never select the resident solely from a client-supplied ID. |
| Rewards | `GET /rewards`, future `POST /me/redemptions` | Versioned catalogue; central eligibility, stock, debit, idempotency and concurrency checks. No redemption implementation in Phase 7. |
| Device registration | Operator enrollment, `GET /device` | Approved registry, scopes, expiry, revocation and key rotation. No anonymous self-registration or operator credential in a browser. |

The portal can reuse shared validation schemas, API response types, translation conventions and brand tokens (`apps/kiosk/src/styles` and existing primitives after a deliberate shared-component extraction). It should have its own responsive navigation and resident authentication. Do not copy kiosk hardware controls, device credentials, simulation panels, session state or gateway APIs. Personal QR, points, history and reward screens remain unimplemented.

## Device and resident security design

- Device credentials remain on the mini PC's server side in private files. Local API credentials, gateway credentials and central device credentials are separate. The mock registry stores token hashes and binds each request to its registered enabled device; request body device IDs cannot override that identity.
- The future central deployment must use HTTPS with certificate verification, operator-approved device enrollment, least-privilege scopes, expiring credentials, rotation/revocation and an audit trail. Consider mutually authenticated TLS or another verified device attestation mechanism after deployment constraints are known. A static development bearer token is not that final mechanism.
- The HTTP client rejects plaintext URLs, embedded URL credentials, query/fragment base URLs, and redirects. It has bounded connect/request timeouts and no automatic HTTP retry; only the durable outbox schedules retries. TLS verification is not disabled. Mock mode and `https-mock` are blocked outside local/testing environments.
- Resident portal sessions/tokens are distinct from device credentials. Account/history/points endpoints must derive resident ownership from server authentication. CSRF/session policy, QR expiry/revocation, authorization scopes and rate limits require implementation in the real central project.
- The production authority must validate registered device status, session authorization, event provenance and verified physical evidence before computing rewards. A JSON boolean from an untrusted caller is not sufficient physical proof. Phase 7 accepts deliberately simulated evidence only and cannot attest real sensors.
- No local frontend route modifies reward balances. Device and session authorization remain enforced by the local API. The mock authority's initial 120 points, demo resident and configured per-bottle rate are fictional fixtures and always labelled mock.

## Durability and offline policy

The physical deposit and local transaction/outbox creation remain atomic. The worker freezes the outbound payload, claims a 30-second lease and releases local write locks before submitting. It applies a validated receipt and marks the outbox processed in one transaction. A crash after central commit is recovered using the same transaction ID and frozen payload. Expired leases can be reclaimed; live leases prevent duplicate workers from claiming the same record. A duplicate receipt cannot create a second balance credit.

Retry intervals are 5, 10, 20, 40, 80, 160, 300 and at most 300 seconds, with eight attempts per automatic retry cycle. Terminal failures or budget exhaustion leave records blocked. `smartcycle:sync-resume` explicitly requeues a retained transaction after operator investigation; it does not change its payload or transaction ID. No unresolved physical record is deleted. No sync operation sends or replays a motor command.

When sync mode is enabled, session identification requires a successful live mock authority response; unavailable central identification creates no new session. Existing confirmed physical deposits remain durable during disconnection. Local confirmation stays null until a valid authority receipt is reconciled. A lost acknowledgment may mean the authority committed already; the UI correctly shows pending locally until reconciliation.

All real bottle sessions remain disabled, including offline. Readiness explicitly returns `real_sessions_allowed: false`; serial access and production simulation writes remain locked. Keeping legacy Phase 5 mock mode available is not approval for real offline bottle acceptance. A production admission/expiry policy and verified central connectivity are prerequisites for enabling real sessions later.

Connectivity reflects the last authenticated check and becomes unknown after 15 seconds. It is not a promise of internet reachability. Per-transaction retry/conflict errors remain separate from current connectivity; a healthy later readiness response cannot erase a blocked transaction.

Laravel HTTP timeout, authentication, redirect and fake-test behavior was checked against the [official HTTP client documentation](https://laravel.com/framework/docs/13.x/http-client). See [setup and recovery](../deployment/phase-7.md).
