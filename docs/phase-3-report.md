# Phase 3 completion report

Verified on 2026-10-29 (Asia/Manila). Work stops at resident QR and mock session navigation.

## Implemented

- Functional Idle → QR Identification → Resident Welcome → Ready to Recycle practice flow.
- Typed resident display, account snapshot, and session models; separate mock account service and guarded session controller.
- Configurable transport-neutral scanner interface with a development-only simulator, without assuming HID, camera, or serial hardware.
- Strict mock QR payload validation, invalid/unknown/service-failure states, duplicate-scan rejection, and stale-result protection.
- Fictional first name and mock-confirmed balance, explicitly labeled in English and Filipino.
- In-memory session initialization, safe cancellation/end actions, inactivity warning/extension/expiry, abort on reset, and personal-data clearing.
- Guarded hash/preview/history navigation: Welcome and Ready cannot be reached as an identified session without a successful lookup.
- Preserved Phase 2 visual system and unrelated previews. No new dependencies or backend/database changes.

## Important files

- `apps/kiosk/src/session/{models,controller,config,useResidentSession}.ts`
- `apps/kiosk/src/services/residents.ts`
- `apps/kiosk/src/scanner/adapter.ts`
- `apps/kiosk/src/screens/ResidentFlow.tsx`
- `apps/kiosk/src/i18n/session.ts`
- `apps/kiosk/src/App.tsx`, `styles.css`, `.env.example`
- `apps/kiosk/src/session/controller.test.ts`, `src/App.test.tsx`
- `tests/browser/session.spec.ts`, updated `tests/browser/health.spec.ts`
- `tests/production/scanner.spec.ts`, `playwright.production.config.ts`
- `docs/architecture/resident-session.md`

## Commands and actual results

| Check | Result |
| --- | --- |
| `npm.cmd run typecheck` | Passed |
| `npm.cmd run lint` | Passed |
| `npm.cmd test` | 39 tests passed across 3 files |
| `npm.cmd run build` | Passed; production bundle generated |
| `npm.cmd run test:browser` | 24 checks passed across 1920×1080, 1366×768, and 1280×800 |
| `npm.cmd run test:production` | 1 passed against the built app served on port 5174; simulator absent and protected route blocked |
| Screenshot review | QR in English, Welcome and Ready in Filipino inspected at 1366×768 |

Unit tests cover invalid payloads (including newline/oversized inputs), unknown accounts, transition guards, balance display, cancellation, no identity restoration, duplicate scans, late responses, expiry without timer polling, service failures, scanner disposal, and production disablement. Browser checks cover bilingual layouts, real health diagnostics, no browser-storage identity, reload/history guards, timeout warning/extension/reset, keyboard/touch controls, and reduced motion.

Initial component tests were affected by queued hashchange events from test setup; fixture setup now uses history replacement instead of scheduling navigation events. The previous phase's image test also read readiness before image load under concurrent browser execution; it now waits for the image to finish. Both failures were corrected and the full relevant suites passed. Playwright emitted only its existing nonfatal color-environment warnings.

Laravel and Python files were unchanged, so their unit suites were not rerun; the real Laravel health endpoint was exercised by browser tests. Physical touchscreen behavior was not tested.

## Run and manually verify

1. Start the kiosk with `npm.cmd run dev` from the root. Start the API using the existing README instructions if you also want health diagnostics.
2. Open `http://127.0.0.1:5173`. Press **TOUCH TO START**.
3. In the **Development-only simulated scanner** form, enter `bad` and submit: invalid QR is shown. Enter `DEMO-999`: unknown identifier is shown.
4. Enter `DEMO-001` and submit. Expect **Welcome, Demo!**, **120**, and **Mock-confirmed Eco-Points** with an explicit fictional-account disclaimer.
5. Continue to recycling. Ready to Recycle clearly says processing is unavailable and not to insert a bottle.
6. Cancel or end the session. The kiosk returns to idle, and a new QR attempt has a blank input with no restored name or balance.
7. Leave a session inactive for 105 seconds to see the warning; use Keep session active to extend, or allow 120 seconds total inactivity to clear the session. The timeout is configurable through `.env`; restart Vite after editing it.
8. Switch English/Filipino in QR, Welcome, and Ready. Open `/#ready` directly or refresh Welcome: identification is required again.

For the production check, run `npm.cmd run build`, then in a separate terminal from `apps/kiosk` run `npx.cmd vite preview --host 127.0.0.1 --port 5174 --strictPort`. From the root run `npm.cmd run test:production`. This test intentionally uses a separate production preview port; API diagnostics on that origin are not part of the production scanner test.

## Limitations and unresolved details

All identities and points in this phase are fictional mock fixtures. They are neither production identities nor authoritative balances, and no points are awarded. No real QR hardware, server-side identity verification, resident authentication, transactions, cloud integration, or bottle acceptance is implemented.

All current session states are mechanically idle, making reset safe in this phase. A future hardware phase must add a verified mechanical safety interlock before physical operation is possible. Device model/transport, real payload format, authorization, central account API, offline identity policy, and confirmed balance source remain unresolved.

See [session architecture](architecture/resident-session.md) for request cancellation, privacy boundaries, timeout behavior, and future integration requirements. No Phase 4 work was started.
