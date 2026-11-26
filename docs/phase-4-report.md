# Phase 4 completion report

Verified 2026-10-29 (Asia/Manila). Phase 4 only: animated bottle processing from simulated hardware events.

## Implemented features

- Typed nine-state bottle controller and runtime-validated versioned hardware-event proposal.
- Reusable single-opening SVG/Motion bottle animation, including inspection, gate acknowledgment/open distinction, deposit, rejection, removal, stopped error state, and reduced-motion support.
- Development-only `MockHardwareAdapter` and controlled event panel; no real motor or device operations.
- Per-session simulated deposit count; no count before physical-deposit simulation confirmation, no duplicate increments, and no Eco-Points awards.
- Event/session/operation correlation, sequence and timestamp guards, duplicate detection, and bounded per-operation event tracking.
- Explicit 30-second simulation timeouts, bin-full/device-failure/disconnect handling, and token-correlated safe recovery.
- Session reset interlock for cancellation, inactivity, hash navigation, and a best-effort browser leave-page warning. Active operations must be resolved before identity/count clearing.
- English/Filipino status, failure, recovery, and simulation controls.

## Important files

- `packages/contracts/src/hardware.ts`, `src/index.ts`, `schemas/v1/hardware-event-proposal.schema.json`
- `apps/kiosk/src/hardware/{models,controller,MockHardwareAdapter}.ts`
- `apps/kiosk/src/components/BottleMachineAnimation.tsx`, `HardwareSimulationPanel.tsx`
- `apps/kiosk/src/screens/BottleWorkflow.tsx`, `src/i18n/bottle.ts`
- `apps/kiosk/src/session/{controller,models,useResidentSession}.ts`, `App.tsx`, `styles.css`, `.env.example`
- `apps/kiosk/src/hardware/controller.test.ts`, `components/HardwareSimulationPanel.test.tsx`
- `tests/browser/bottle.spec.ts`, updated component/production tests
- `docs/architecture/bottle-workflow.md`

## Actual verification

| Command / check | Result |
| --- | --- |
| `npm.cmd run typecheck` | Passed |
| `npm.cmd run lint` | Passed |
| `npm.cmd test` | 55 tests passed across 5 files |
| `npm.cmd run build` | Passed |
| `npm.cmd run test:browser` | 39 tests passed across 1920×1080, 1366×768, and 1280×800 |
| `npm.cmd run test:production` | Passed; no scanner/hardware simulation controls exposed on the built application |
| Visual inspection | English waiting/accepted and Filipino accepted workflow reviewed at 1366×768; deposited bottle adjusted to fit inside the illustrated bin |

Tests cover ordered acceptance, rejection/removal/reset, missing deposit confirmation, sequence/event replay, stale/future timestamps, wrong session/operation, duplicate detection, disconnect/reconnect, bin full, device failure, recovery token expiry, disabled adapters, and session end/inactivity interlocks. Browser checks also verify a single opening, unchanged zero count before deposit, two distinct successful operations counted correctly, both languages, 56 px targets, viewport fit, hash navigation guards, and previous-phase behavior.

An initial lint check found byte-order-mark whitespace introduced while prepending imports to existing UTF-8 files; it was removed and lint passed. No unresolved test failures were observed. Existing Playwright color-environment warnings remain nonfatal. Backend and gateway files were unchanged; their unit suites were not rerun. Browser health tests still exercised the existing real local API.

## Run and manually verify

1. Start Vite with `npm.cmd run dev` from the repository root. Use existing README instructions for the local API.
2. Open `http://127.0.0.1:5173`, start, enter `DEMO-001` in the development QR simulator, and continue to recycling.
3. Acceptance: **Detect bottle → Send measurement → Eligible bottle → Acknowledge gate command → Confirm gate open → Confirm physical deposit**. Count stays zero until the final event. “Bottle Accepted!” follows the presentation animation.
4. Before another bottle: **Request safe recovery → Confirm safe reset**. This explicitly simulates opening-clear, gate-closed, mechanism-idle, and bin-available conditions.
5. Rejection: **Detect bottle → Reject bottle → Show removal guide**. New detection and recovery are blocked until **Confirm bottle removal**, then perform safe recovery/reset. The same opening is used and count stays unchanged.
6. Missing confirmation: stop after gate acknowledgment/open and wait 30 seconds without sending further progress. Expect ERROR and no deposit count. Resolve through explicit safe recovery.
7. Test **Bin full**, **Device failure**, and **Disconnect device**. Reconnect alone must not clear ERROR; request and confirm safe recovery after resolving the simulated fault.
8. Press End practice session during detection or gate operation, or let session inactivity expire. Expect a held session-ending notice. It returns to idle only after safe recovery/reset. Direct `#idle` navigation is also held.

`VITE_HARDWARE_ADAPTER=mock` selects the mock adapter for development. Use `disabled` to disable it; restart Vite after environment edits. Production builds disable simulation irrespective of that setting. Production smoke setup remains `npm.cmd run build`, then `npx.cmd vite preview --host 127.0.0.1 --port 5174 --strictPort` from `apps/kiosk`, then `npm.cmd run test:production` from the root.

## Limitations and unresolved integration

All hardware confirmations, weight values, gate movements, deposits, and bottle counts here are simulations. The event names and reset assertions are application proposals, not verified ESP32 events. The frontend does not infer material from weight or award points. Existing mock account balances are untouched.

No physical reader, sensors, pin assignments, motor angles, real timing, deposit sensor, gateway connection, central service, durable transactions, or restart recovery is implemented. The animation is schematic. State is in memory; browser unload prevention is best-effort and does not replace firmware safety or durable reconciliation. These limitations are documented in [bottle workflow architecture](architecture/bottle-workflow.md).

Phase 4 ends here. No later phase was started.
