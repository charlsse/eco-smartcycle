# Phase 3: mock resident identification and session flow

> Phase 5 update: the active UI now uses Laravel-persisted sessions/events. See [local transactions](local-transactions.md) and [API v1](local-api-v1.md). Frontend-only descriptions below document the earlier phase.

This phase implements a frontend-only practice session. Laravel health, SQLite, and the mock hardware gateway remain unchanged. No real identity, authorization, balance verification, bottle processing, or reward logic is added.

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> QR: Touch to Start
    QR --> QR: Invalid / unknown / unavailable
    QR --> Welcome: Mock service returns valid demo account
    Welcome --> Ready: Continue
    QR --> Idle: Cancel / inactivity
    Welcome --> Idle: Cancel / inactivity
    Ready --> Idle: End / cancel / inactivity
```

## Boundaries

- `session/models.ts` defines display-only resident data, a mock account snapshot, and an ephemeral kiosk session. The session is a discriminated state: only Welcome and Ready contain a resident and balance.
- `services/residents.ts` defines `ResidentService`, exact QR validation, and a fictional mock response. Only `DEMO-001` resolves to first name **Demo**, with **120 mock-confirmed Eco-Points**. These are test fixtures, not approved reward rates, real residents, or actual verified balances.
- `scanner/adapter.ts` defines a transport-neutral subscribe/dispose interface. The simulator emits only through the explicitly labeled form submission. No global barcode-keyboard capture, camera permissions, Web Serial, USB access, or physical transport assumption is made.
- `session/controller.ts` owns transition guards, the account request, session initialization, expiry, and clearing. It clones the mock account response into an independent display snapshot; it cannot mutate an account ledger.
- `session/useResidentSession.ts` connects React subscriptions, scanner cleanup, timers, and activity/visibility listeners.

`VITE_QR_SCANNER=simulated` is honored only when Vite's `import.meta.env.DEV` is true. Use `disabled` to turn it off during development. Unknown settings also fail closed. Production builds show an unconfigured-reader message and cannot use the simulator, even if the environment example requests `simulated`.

## Validation and race handling

Inputs must be strings of exactly eight characters matching `DEMO-` followed by three ASCII digits. Whitespace, trailing newline, URLs, JSON, oversized payloads, and other types are rejected. A syntactically valid unknown identifier (for example `DEMO-999`) is distinct from malformed input. Payloads are never logged or sent to Laravel.

The simulator clears its input on submission. Identification is permitted only in QR state and only when the development simulator is enabled. Duplicate scans while a lookup is pending are ignored. The service result must have the expected fictional resident identity, mock source, mock-confirmed marker, and a nonnegative safe-integer balance before a session is created. This is a mock contract check, not a production authorization scheme.

Cancellation and timeout abort the pending request and advance a request generation counter. Late results, including services that ignore abort, cannot recreate or replace a cancelled session. Expiry is checked again when a result arrives and before continuing to Ready.

## Inactivity and clearing

Default inactivity is 120 seconds. `VITE_SESSION_TIMEOUT_SECONDS` supports 30–600 seconds; invalid values use 120. A bilingual warning appears for the last 15 seconds with an explicit keep-active control. Pointer presses and key presses refresh the deadline; passive mouse movement and API responses do not. Successful identification starts a fresh inactivity window.

The controller compares wall-clock deadlines every second, on focus/visibility changes, before actions, and after asynchronous completion. Returning from a suspended tab cannot revive an expired session. Normal timer expiry may be up to one polling interval after the deadline. OS scheduling can delay rendering; on resume the elapsed deadline is enforced.

All implemented states are mechanically idle. No hardware operation exists, so cancellation is safe throughout this phase. A future physical workflow must introduce a real mechanical interlock and reconciliation policy before enabling mechanisms; this phase does not claim that interlock already exists.

Reset drops the session reference, resident snapshot, balance, session ID, pending request, and deadline. The unmounted QR form drops raw input and the next attempt starts blank. No resident details, session, or payload are written to localStorage, sessionStorage, cookies, IndexedDB, browser history, logs, SQLite, or a server. Garbage collection timing is browser-controlled; cryptographic memory erasure is not claimed. Static fictional fixtures remain source code.

## Navigation

URLs contain only screen names. Direct `#welcome` and `#ready` navigation, refresh, history navigation, and the preview selector always require a fresh QR identification. Ordinary progression replaces the hash without recreating the session. External hash navigation ends the current session before routing.

The Phase 2 Inspection, Accepted, Rejected, Summary, and Maintenance screens remain visual previews, disconnected from the session. Preview controls are hidden during QR, Welcome, and Ready. They cannot award points, start physical processing, or construct an identified session.

## Unresolved integrations

The physical QR reader, transport, real QR payload format, backend resident lookup, authentication, authorization, central account API, confirmed rewards source, and offline identity policy are unconfirmed. Real QR identity and account authorization must be validated server-side in a later explicitly requested phase. A production scanner adapter and real authoritative service must not be enabled by treating this mock identifier as a credential.
