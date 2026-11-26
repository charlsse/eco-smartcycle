# Local phone-free demonstration

Run `npm.cmd run dev` from the repository root and open **http://127.0.0.1:5173**. The local kiosk defaults to a guided demo using the original kiosk design: branded header, Barangay Cembo identity, promotional idle slides, touchscreen buttons, resident screens, and bottle machine animation. The combined `node scripts/dev-local.mjs` launcher uses the same local kiosk behavior. No API, mobile phone, OTP, physical bottle, or connected hardware is needed for the demo itself.

Choose a scenario in the footer and click **Touch to start**, then **Next** to walk through the supplied flowchart: initialization, bottle detection, weighing, acceptance, QR identification, resident authentication, gate opening, transaction submission, device authentication, duplicate detection, crediting points, confirmation, and return to standby. **No bottle — wait** demonstrates the initialization loop. The scenario selector also demonstrates invalid bottles, failed resident authentication, invalid devices, and duplicate transactions. Rejected runs never award points. Changing scenarios restarts the presentation.

All identifiers, measurements, authentication checks, gate operations, transactions, and points are simulated in React memory. A successful run credits five demonstration points, from 120 to 125, once. Restarting, returning to the start, or refreshing restores the initial balance. The admin database and resident portal are not modified. There are no network calls in the demo component.

The operational app remains available by setting `VITE_GUIDED_DEMO=false` when starting Vite. Production builds and the existing test-mode entry retain the operational app.

## Revert this request

The original entry file is preserved at `.tools/demo-flow-rollback/main.tsx.original`. To revert only this request, restore that file to `apps/kiosk/src/main.tsx`, then remove the three added files under `apps/kiosk/src/demo/` and this document. Leave all admin-console work and existing environment configuration intact. No existing environment file or package script was changed.
