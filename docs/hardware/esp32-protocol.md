USB update: the separately versioned [Node USB sensor integration](usb-serial-integration.md) and compiled sensor firmware are now available. This document describes the retained Python mock protocol; its serial transport remains locked.

# Phase 6 proposed ESP32 protocol

Update: a separate [receive-only sensor commissioning candidate](../../firmware/esp32-commissioning/README.md) now exists. Its `smartcycle-telemetry-1` frames cannot enter this business-event protocol. The original gateway SerialTransport remains locked; the commissioning tool opens a reviewed USB port only with explicit operator approval and never writes commands. No physical verification has occurred. See [prototype status](../prototype-integration.md).

This is a proposed application contract, **not existing or verified ESP32 firmware**. The running transport is a mock. The `SerialTransport` interface stores configurable candidate port/baud values but refuses every open/read/write attempt. PySerial is not installed or activated by this phase.

## Framing and messages

Proposed serial framing is UTF-8 JSON, one object per LF-terminated line (NDJSON), maximum 4096 bytes before LF. No binary payloads, duplicate JSON keys, NaN/Infinity, empty frames, unsupported versions or extra fields. Partial reads accumulate until LF; oversized/incomplete frames and decoding failures cause a safe communication fault. No message is interpreted as a partial command. Reconnection discards partial framing state.

The schema is [esp32-message-proposal.schema.json](../../packages/contracts/schemas/v1/esp32-message-proposal.schema.json). Python validates the envelope/payload and operation transition; Laravel independently validates it before committing business state.

```json
{
  "protocolVersion": "esp32-proposal-1",
  "messageId": "10000000-0000-4000-8000-000000000001",
  "operationId": "20000000-0000-4000-8000-000000000001",
  "eventType": "measurement_received",
  "timestamp": 1793275200000,
  "sequence": 2,
  "payload": {"weightGrams": 23.5}
}
```

IDs above are illustrative mock values. `timestamp` is epoch milliseconds in this mock protocol; do not replay the literal example. Actual ESP32 clock/uptime synchronization and reboot epochs must be designed and tested before a real transport. Mock messages older than 15 seconds or over 2 seconds ahead are rejected. Sequence increases per operation; IDs deduplicate exact messages, conflicting reuse is rejected. Heartbeats are connection-scoped (`operationId=null`, empty payload), not bottle operations. Repeated heartbeat IDs do not refresh liveness.

| eventType | Payload / meaning |
| --- | --- |
| heartbeat | Empty; connection liveness only |
| bottle_detected | Empty; begin inspection for the active operation |
| measurement_received | `weightGrams`: finite numeric grams; not material identification |
| validation_accepted | Empty; mock eligibility result, not deposit or rewards |
| validation_rejected | `reason`: ineligible or inspection_failed |
| command_ack | `commandId`, `commandType`: request_accept or request_reset; receipt/acceptance only |
| gate_open_confirmed | Empty; separate proposed position confirmation, only after correlated acceptance ACK |
| deposit_confirmed | Empty; separate proposed deposit-sensor confirmation, only after gate-open state |
| bottle_removed | Empty; rejected bottle retrieved from the SAME opening |
| reset_complete | `commandId`, `recoveryId`, literal true openingClear/gateClosed/mechanismIdle/binAvailable; only after reset ACK |
| bin_full | Empty; processing inhibited |
| device_error | `reason`: device_failure or disconnected; processing inhibited |

No event reports a second rejection chute. No ACK, animation, servo command or weight reading proves physical deposit. Real firmware must never emit confirmation events unsupported by actual sensors.

## Commands versus confirmations

A proposed transport command contains `protocolVersion`, `commandId`, `operationId`, `action` and `payload`. Only `request_accept` (empty payload) and `request_reset` (`recoveryId`) can reach the mock transport's write interface. It records bytes but performs no I/O and generates no automatic ACK or physical success.

The loopback control plane also accepts `begin_operation`, `release_operation` and `inhibit_operation`. These are gateway metadata/software-inhibition operations, not servo instructions and not firmware commands. Binding supplies a starting sequence and whether recovery is required. Laravel may bind/release safely or inhibit on cancellation automatically; it never automatically replays acceptance/reset proposals.

Command IDs and status are journaled before dispatch. A duplicate returns the recorded outcome without another write. A process restart or failed response leaves pending commands `unknown`; operators must reconcile, not replay motors. No frontend route accepts motor angles, PWM, pin numbers or arbitrary command names.

## Durable delivery and trust

The gateway uses its own small SQLite journal for transport events/command outcomes and a single-process file lease. This is not a transaction or points ledger. Its stable journal ID and monotonically increasing cursor survive restart. Laravel stores `gateway_links`, `gateway_receipts` and `gateway_commands`; receipt ingestion, cursor advancement and business effects are atomic. Invalid domain events are retained as rejected receipts and force ERROR; unresolved journal gaps/replacement block processing. Nothing is silently deleted.

The API binds only `127.0.0.1`, requires a separate private bearer token on every route, rejects browser Origin headers and unexpected Host headers, limits request bodies, and sends no CORS permission. Mock injection additionally requires explicit enablement. The standard-library server is a local development control plane, not an Internet/public production server. Protect host accounts and token files. Unsigned NDJSON alone is not authentication over an untrusted physical/network transport; firmware pairing, access control and any cryptographic handshake remain a verification requirement.

Python logs IDs/types/fault reasons, not credentials or resident details. Only operation IDs cross this boundary; resident identities, account data and points calculations stay out of firmware and the gateway.
