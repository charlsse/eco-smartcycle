# Local API v1 (Phase 5)

All `/api/v1` endpoints require `Authorization: Bearer <device-token>`. Devices are provisioned through a local CLI; there is no public registration endpoint. All reads and writes are device-scoped. Foreign session/submission/transaction IDs return 404. Unknown/disabled tokens return 401. CORS alone is not authorization.

The React development client uses a same-origin `/local-api` proxy. Its loopback Vite server injects the device credential; the browser never receives it. The proxy checks Host and same-origin Origin/fetch metadata and only targets IPv4 loopback. Never expose this development server to the LAN or Internet. Production deployment of a trusted local client/proxy is not implemented, and production builds disable simulation.

| Method / path after `/api/v1` | Purpose |
| --- | --- |
| GET `/health` | Versioned local API/SQLite health (same harmless response as legacy `/api/health`) |
| GET `/readiness` | Schema readiness, mock-only mode, simulation enabled, approved_rate=false; no hardware readiness claim |
| POST `/sessions` | `{ "qr": "DEMO-001" }` validates against mock central account; creates or resumes the device's active session |
| GET `/sessions/{id}` | Current session, bottle snapshot, sequence and session transactions |
| POST `/sessions/{id}/complete` | Empty object; safe completion or persisted completion_requested |
| GET `/submissions/{id}` | Persisted submission state and measurements |
| GET `/transactions/{id}` | Transaction, normalized session/device/resident fields and explicit measurement units |
| GET `/sync/pending` | Device's pending outbox count and items; mock-only, no network synchronization |
| POST `/events` | Proposed mock event envelope, validated against server state |
| POST `/submissions/{id}/recovery` | Request a mock recovery token; does not move a mechanism |
| POST `/submissions/{id}/reconnect` | Mark mock connection restored; does not clear the error or assert physical safety |

Every POST needs a new `Idempotency-Key` of 1-100 ASCII letters/digits/hyphens, reused unchanged for retries. A successful replay includes `Idempotency-Replayed: true`. Changing a request body/path with the same key returns 409. All simulation writes (identification, events, recovery, reconnect) additionally require `APP_ENV=local|testing` and `KIOSK_SIMULATION_ENABLED=true`. Completion can safely request closure independently of whether new simulation is enabled. None of these endpoints controls physical motors, gates or serial devices.

Event envelope follows `packages/contracts/src/hardware.ts`: `schemaVersion=proposal-1`, `source=mock`, sessionId, operationId, eventId UUIDs, sequence, occurredAt epoch milliseconds and type. Measurement uses numeric `weightGrams`; reset includes a server-issued recoveryId and four literal true safety flags. See [state machine](bottle-workflow.md) and [persistence rules](local-transactions.md). TypeScript v1 snapshots and runtime validation are in `packages/contracts/src/local.ts`.

Errors use HTTP 401/403/404/409/422/500 with:

```json
{"error":{"code":"invalid_request","message":"Validation explanation","details":{},"request_id":"generated-uuid"}}
```

Validation details may contain field errors. Internal errors return a generic message, never stack traces or credentials. A 4xx does not commit an operation. On a network/5xx error, retry the exact request/key because the response outcome may be unknown. There is no client-supplied points field or endpoint that confirms rewards. Only the explicit local mock-authority CLI processes receipts in this phase.
