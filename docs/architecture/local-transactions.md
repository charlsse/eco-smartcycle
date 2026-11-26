# Phase 5 local transactions

Laravel now owns session and bottle state, transaction proposals, and the durable outbox. The active kiosk uses `DurableHardwareAdapter`: a development control sends a proposed mock event, Laravel validates and commits it, then the returned snapshot drives the existing single-opening animation. The original in-memory controller remains a unit-tested simulation reference; it is not the active transaction authority.

## Data model

```mermaid
erDiagram
    devices ||--o{ kiosk_sessions : owns
    kiosk_sessions ||--o{ bottle_submissions : contains
    bottle_submissions ||--o{ operation_events : records
    operation_events ||--o| sensor_measurements : measures
    bottle_submissions ||--o| local_transactions : proposes
    sensor_measurements ||--o| local_transactions : supports
    local_transactions ||--|| sync_outbox : queues
    devices ||--o{ api_requests : deduplicates
```

`kiosk_sessions` is named explicitly to avoid Laravel's unrelated HTTP session table. Query-builder services operate on normalized tables with foreign keys, restrictive deletes, UUIDs, and unique constraints. There is no resident account table or cumulative local points ledger.

| Record | Data / invariant |
| --- | --- |
| devices | Generated high-entropy token stored as SHA-256; enabled flag; unique token hash |
| kiosk_sessions | Device FK, opaque `mock:DEMO-001` reference, status, active operation, completion timestamp; unique nullable active-device FK prevents two open sessions per device |
| bottle_submissions | Eligibility, rejection reason, physical confirmation, phase, gate state, connectivity, failure, persisted deadline, recovery token and event sequence |
| sensor_measurements | Explicit `weight_grams`, `unit=g`, source-labelled JSON, unique event FK; weight never establishes PET eligibility |
| operation_events | Unique event UUID, operation FK, unique operation/sequence, event time, payload and hash |
| local_transactions | One per submission and deposit event; immutable measured-weight reference, proposed/confirmed points, rate label, status, sync status, mock receipt/source, timestamps |
| sync_outbox | One per transaction, payload, pending/waiting_configuration/processed state, attempt count and processed time |
| api_requests | Device/key uniqueness, method/path/body fingerprint, committed response and status for retries |

Session/device/resident reference and measurement data are returned by the transaction detail API through joins; copying them into a second ledger would create competing values. Rejected or unconfirmed submissions remain auditable without creating a rewards transaction.

## Points and authority

`DemoPoints` accepts only eligible, physically confirmed deposits with a recorded measurement. `DEMO_POINTS_PER_BOTTLE` is an explicitly artificial fixed-per-bottle demonstration rule, NOT an approved rate or a weight conversion. Valid configuration is an integer from 0 to 1,000,000. Blank/invalid configuration stores `awaiting_rate`, null proposed points, and an outbox item waiting for configuration. It never assumes a rate. Existing proposals are not repriced after configuration changes; retrospective approval/repricing policy is deferred.

With a configured demo rate, a deposit creates `pending_confirmation` with `confirmed_points=null`. `MockCentralService` is an in-process stand-in, not an existing cloud backend. Its default `pending` mode returns no receipt. Only its explicit `confirm` response produces `mock_confirmed` and confirmed demonstration points; `reject` produces `mock_rejected` with no confirmed points. A unique mock receipt and atomic outbox processing prevent repeated confirmations. The UI labels both the demonstration rate and mock-central confirmation. The fictional welcome balance (120) is a separate mock account snapshot and is never incremented locally.

## Reliability and recovery

Every mutation requires device authorization and `Idempotency-Key`. The idempotency middleware acquires SQLite's writer lock before reading mutable state; the operation event, measurement, state change, transaction, outbox item, and request response commit together. Laravel-rendered error responses also roll back the transaction. A reused key with a different method/path/body is a 409 conflict. Identical successful requests replay the original committed response. Identical event IDs also deduplicate across different request keys. Read snapshots use a database transaction for consistency.

SQLite uses foreign keys, WAL, FULL synchronization, a 5-second busy timeout and bounded transaction retries. This protects database consistency; it is not a claim that damaged storage or power loss has been physically tested. Back up SQLite consistently (including WAL via SQLite's backup facility), not by copying a live database file alone.

Laravel rejects unknown event fields/types, nonnumeric or negative weights, invalid state transitions, wrong device/session/operation ownership, repeated sequences, old operations, events more than 15 seconds old or 2 seconds ahead, and mismatched recovery tokens. Input times and sequence must be JSON integers. These windows are simulation safeguards, not verified hardware timing.

Progress has a persisted 30-second confirmation deadline. API access after expiry records a safe ERROR; late deposit confirmation cannot create rewards. No background physical watchdog is claimed. Browser polling displays committed timeout state. The real firmware's safety watchdog remains future work.

Cancellation enters `completion_requested` when a bottle may occupy the machine. It cannot release the device until a token-correlated mock reset asserts opening clear, gate closed, mechanism idle and bin available. Removed rejected bottles require removal confirmation before normal recovery. A reset creates a new operation ID, preserving the old submission/events. Finishing a session releases the unique active-device slot; transactions and outbox remain intact.

On lost responses, the browser blocks further simulation and retains the exact request/key in memory for explicit retry. Successful replay may describe the state at the original commit; subsequent polling obtains current state. On reload, browser identity is cleared, and identifying the same demo account resumes the unresolved server session. There is no localStorage/cookie transaction store. If an event never reached Laravel before a browser crash, it was never confirmed and is not invented on restart. An accepted server commit survives application restart, covered by the file-backed SQLite test. Unresolved operations are never silently deleted.

## Privacy and scope

Only the fictional opaque resident reference is stored in the session table; names and account balances are not maintained as local account records. Idempotency response records contain the fixed mock display snapshot and transaction snapshots for reliable replay. SQLite, credential files and logs remain private, ignored local files. No retention purge is implemented: audit/idempotency/outbox data is deliberately retained, including unresolved operations. A real resident retention policy, encryption/OS provisioning, real identity verification and cloud credentials require a later approved design. Do not use real resident data in this phase.
