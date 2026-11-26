# Phase 4 simulated bottle workflow

> Phase 5 update: the active UI now uses Laravel-persisted sessions/events. See [local transactions](local-transactions.md) and [API v1](local-api-v1.md). Frontend-only descriptions below document the earlier phase.

This is an application-level simulation, not a verified ESP32 protocol or a physical safety controller. No motors, serial ports, sensors, or real hardware commands are used. The firmware remains responsible for low-level safety in a future integration.

## State transitions

| State | Required next input | Result |
| --- | --- | --- |
| WAITING | `bottle_detected` | DETECTED; one operation occupies the shared opening |
| DETECTED | `measurement_received` | INSPECTING; display the supplied numeric weight |
| INSPECTING | More measurements | Update the inspection display only |
| INSPECTING | `validation_accepted` | ELIGIBLE; no deposit is claimed |
| DETECTED / INSPECTING | `validation_rejected` | REJECTED; bottle stays at the same opening |
| ELIGIBLE | `accept_command_acknowledged` | GATE_OPERATING, acknowledgment only; position remains unconfirmed |
| GATE_OPERATING, acknowledged | `gate_open_confirmed` | Visualize gate open; count remains unchanged |
| GATE_OPERATING, gate open | `deposit_confirmed` | DEPOSIT_CONFIRMED; increment the simulated session bottle count once |
| REJECTED | User opens removal guide | WAITING_REMOVAL; presentation change only, no physical removal implied |
| REJECTED / WAITING_REMOVAL | `bottle_removed` | WAITING_REMOVAL with explicit removal confirmation; no count increment |
| DEPOSIT_CONFIRMED / removal confirmed / ERROR | Request safe recovery, then correlated `reset_complete` | WAITING with a new operation ID |
| Any session state | `bin_full`, `device_error`, or adapter disconnect | ERROR; stop animation and block normal processing |
| Any confirmation-waiting state | Deadline reached | ERROR; no inferred success |

Weight is an observation only. The application does not infer PET material or eligibility from weight. A servo acknowledgment does not imply gate position or deposit success. Deposit count is independent of account balances; no Eco-Points are awarded.

## Contract proposal and correlation

`packages/contracts/src/hardware.ts` and `schemas/v1/hardware-event-proposal.schema.json` define **proposal-1**, explicitly limited to `source: mock`. Each event contains:

- `sessionId`: active practice session identifier.
- `operationId`: controller-issued operation identifier. Rotated only after explicit safe reset.
- `eventId`: unique event identifier.
- `sequence`: increasing positive integer within the operation.
- `occurredAt`: integer epoch milliseconds, from the same simulated clock domain.
- `type` and the matching event-specific payload.

Runtime validation rejects unknown fields, malformed envelopes, negative/nonfinite weights, and incomplete reset safety assertions. Validation rejection carries a proposed reason; device errors distinguish failure/disconnection. These are contract proposals, not sensor specifications or existing firmware messages.

Only events matching the current session and operation are considered. Events older than the operation start, more than 15 seconds old, more than 2 seconds in the future, repeated event IDs, or non-increasing sequences are rejected. The timestamp windows are simulation transport policy, not physical mechanism timing. Correlated well-formed but out-of-order events consume their sequence and are ignored; they cannot be replayed later to force a transition. Duplicate detections never start a second bottle. Per-operation event tracking is limited to 4096 events; excess traffic stops processing and still permits an explicit recovery confirmation.

## Animation and the shared opening

`BottleMachineAnimation` renders one shared opening and a schematic cutaway collection bin. WAITING shows a faint illustrative bottle outside the opening. Detection moves it to inspection; measurement events enable a restrained scan effect. Eligibility does not move it into the bin. A command acknowledgment leaves the gate closed/unconfirmed; only gate-open confirmation changes the schematic gate.

Only `deposit_confirmed` starts the final motion into the bin. “Bottle Accepted!” appears when that presentation animation completes. The domain count updates on the event itself; animation completion never changes hardware or account state. On rejection the bottle returns to the same opening and remains visible until `bottle_removed`; there is no second rejection chute. ERROR stops Motion controls and scanning. Reduced motion completes presentation changes immediately, with the same event requirements.

Animation durations, drawing angles, dimensions, and example weight are illustrative values only. They are not motor angles, actuation durations, machine geometry, approved acceptance thresholds, or measured hardware specifications.

## Timeout and recovery

Each expected processing/removal/reset confirmation has a 30-second simulation watchdog. Accepted progress events refresh it; UI taps do not. No timer generates a successful event. The controller checks the deadline before receiving events and via the session's one-second tick/focus/visibility checks. A late confirmation cannot turn a timed-out operation into success. A confirmed deposit remains counted if a later reset times out.

ERROR is latched. Reconnecting alone does not recover. Request safe recovery generates a new recovery token. `reset_complete` must match that token and the active operation and explicitly assert all four conditions: opening clear, gate closed, mechanism idle, bin available. Rejection recovery cannot be requested before `bottle_removed`. In ERROR, the explicit reset summary may establish safe conditions after manual fault resolution; normal deposit/removal processing is no longer accepted. If recovery itself times out, its token is invalidated and a fresh request is required.

The development reset control deliberately represents those assertions, not a real sensor measurement. It must never be connected to a real mechanism without a reviewed gateway/firmware protocol and independent confirmations.

## Session safety and privacy

The session owns its bottle controller and count. Safe session end is possible only in WAITING (or before a hardware session exists). Cancel, inactivity, and hash navigation during an active operation latch an end request, enter ERROR, preserve the active operation, and block new bottles. After explicit safe recovery, the next session tick clears identity, session, and count and returns to idle. A pending end cannot be cancelled by further UI activity or used to start another operation.

A `beforeunload` handler requests the browser's leave-page warning while an operation is unresolved. This is only a best-effort browser guard: browsers, crashes, forced reloads, and power loss can bypass it. State is intentionally in memory in this simulation. No durable transaction journal or restart reconciliation is claimed; these must exist before real mechanisms are enabled. There is no real physical operation to continue after this simulated frontend closes.

## Integration boundary

`MockHardwareAdapter` emits events only on explicit developer actions. `VITE_HARDWARE_ADAPTER=mock` is honored only in Vite development mode; `disabled` and unknown values disable it. The simulation panel also independently checks development mode. There is no auto-run success sequence or real motor API. The Python mock gateway and Laravel health API remain unchanged and are not connected to these events.

Unresolved: actual transport, device identity/authentication, event framing, clock/sequence rules across restarts, inspection sensors and eligibility rules, physical gate/deposit/removal confirmations, bin-full detection, mechanism safety, recovery authority, durable event storage, and server-side transaction reconciliation. No approved Eco-Points rate or cloud confirmation service is introduced.
