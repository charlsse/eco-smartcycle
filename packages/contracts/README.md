# Shared contracts

Phase 7 adds `src/central.ts` and `schemas/v1/central-proposal.schema.json`: typed shared domains, mock receipt validation and the proposed central API. Account/history/reward/registration resource contracts prepare for the future portal; only readiness, demo QR verification and transaction submission are executable mock adapter operations. See [central API architecture](../../docs/architecture/central-api.md). The phase descriptions below are historical.

`schemas/v1/health.schema.json` defines the only wire response in Phase 1 using JSON Schema draft 2020-12. `src/index.ts` exports its TypeScript union and strict runtime parser; the kiosk imports this private workspace package directly.

The schema version is a string, independent of the package version. Incompatible changes require a new schema directory and explicit consumer migration. Keep the PHP response, schema, parser, and tests aligned. No hardware event formats, points rates, transaction records, or resident models are invented in this phase. The two legal response pairs are `ok/connected` (200) and `degraded/unavailable` (503).

Phase 4 adds `src/hardware.ts` and `schemas/v1/hardware-event-proposal.schema.json`. These define proposal-1 mock-only events, runtime validation, and explicit safe-reset assertions. They are not a verified ESP32 protocol. See [bottle workflow](../../docs/architecture/bottle-workflow.md).

Phase 5 adds `src/local.ts`: the versioned local API snapshot/transaction types and runtime parser. `/api/v1` uses these snapshots after server commits. Hardware proposals are still mock-only. See [API v1](../../docs/architecture/local-api-v1.md) and [local persistence](../../docs/architecture/local-transactions.md). Only an explicit mock-central receipt can supply confirmed demonstration points; there is no approved conversion rate.

Phase 6 adds [esp32-message-proposal.schema.json](schemas/v1/esp32-message-proposal.schema.json). It is a proposed mock-only transport contract, not a verified firmware format. Python and Laravel both validate it before state changes. Firmware must not report unsupported physical confirmations. See [protocol and framing](../../docs/hardware/esp32-protocol.md).
