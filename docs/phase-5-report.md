# Phase 5 verification report

Implemented Phase 5 only: Laravel-owned mock session/bottle transitions, durable normalized SQLite records, device-scoped API v1 authorization, idempotency, transactional event validation, proposed points and an outbox, explicit mock-authority receipts, and a React client driven by committed API snapshots.

## Actual verification

| Check | Result |
| --- | --- |
| Laravel migrations on development SQLite | Both Phase 5 migrations applied; migrate:status reports Ran |
| Laravel tests | 21 passed, 186 assertions |
| Laravel Pint | Passed |
| TypeScript strict type-check | Passed |
| ESLint | Passed |
| Vitest / React Testing Library | 58 passed |
| Vite production build | Passed |
| Production browser smoke | 1 passed; simulated identification and protected screens remain disabled |
| Isolated Chrome + Laravel + SQLite suite | 45 passed across 1920x1080, 1366x768 and 1280x800 |
| Credential bundle check | Development device token absent from production assets |

Backend coverage includes duplicate requests/events, physical confirmation prerequisites, rejection, pending/unconfigured demonstration rates, ownership boundaries, invalid fields, expired operations, explicit safe completion, mock confirmation/decline, malformed mock receipts and rollback after transaction/outbox insertion. File-backed restart coverage reconstructs Laravel twice and verifies unresolved operations, transactions, outbox records and idempotency responses survive.

Browser integration uses actual HTTP requests and an isolated database/device, not a frontend transaction stub. It includes a server-committed deposit whose response is deliberately lost, followed by retry with the same key, one transaction/count, pending points, and reload recovery. Existing bilingual flows, all screen sizes, touch target/layout checks, cancellation, server timeout, rejection/removal, and origin/credential checks also pass. The 1366x768 pending-transaction screenshot was visually inspected. A history-navigation test was updated to wait for asynchronous completion before navigating back; its session suite also passed twice across all sizes.

## Boundaries and operational notes

- There is no approved points conversion rate. The private development configuration uses a clearly labelled artificial demo rate of 1 point per eligible confirmed simulated deposit; isolated tests use 2. Examples default to no configured rate.
- Default mock authority mode is pending. Only an explicitly invoked mock-authority confirmation can set confirmed demonstration points. SQLite is not a resident points ledger; the fictional welcome balance remains separate.
- No real cloud synchronization, physical transport, mechanical endpoint, production resident authorization, or physical power-loss testing was implemented or claimed.
- Simulation writes require a provisioned device plus local/testing environment and explicit enablement. The server-only proxy credential is kept in ignored local files. No repository initialization or commit was performed.
- Unresolved operations and audit/outbox records are retained. No automatic retention purge or retrospective repricing is implemented. Real deployment provisioning, resident privacy/retention policy and hardware safety remain later work.
- Browser test databases and private credentials are retained under ignored `.tools/browser-*` for diagnosis. Test servers are stopped by the runner; the development database is preserved.

See [Phase 5 setup and commands](deployment/phase-5.md), [API v1](architecture/local-api-v1.md), and [data/recovery architecture](architecture/local-transactions.md). Work stops at Phase 5.
