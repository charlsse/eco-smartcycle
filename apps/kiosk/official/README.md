# Official kiosk

This is the separate official kiosk entry, retaining the original kiosk design and operational application. It directly renders `../src/App.tsx`, including touchscreen account registration, OTP request/verification, Resident Portal sign-in QR, resident linking, and the configured bottle workflow. It does not load the guided demo.

From the repository root, run:

```powershell
npm.cmd run dev:official
```

Open **http://127.0.0.1:5173/official/**. The launcher starts or reuses the existing kiosk API, resident API, Resident Portal, and kiosk server. The phone-free demo remains at **http://127.0.0.1:5173/** during local development. Both entries share the established frontend code, assets, configuration, and API proxy so fixes stay consistent; credentials and databases are not copied.

The launcher also starts the separate loopback machine account API at the port configured by `CENTRAL_API_URL` in `apps/local-api/.env` (8003 in this workspace). This service is required for machine readiness and resident linking; the resident API on 8002 alone is insufficient. If initialization fails, the kiosk shows a specific connection/configuration message and **Retry initialization**. Retrying preserves the request's idempotency key.

The official process is bottle-first: initialize → detect bottle → measure weight → validate eligibility → generate QR and authenticate the resident through the existing phone/SMS flow → open gate → submit transaction → device/duplicate checks → central points confirmation. QR creation and activation require an eligible bottle, a connected machine, and a closed gate. USB sensor observations alone do not establish material eligibility; sensor-only commissioning remains unable to open the gate or award points.

The official entry uses the existing SMS provider, permission gates, budgets, approved recipients, and hardware configuration. Merely opening it does not send an SMS. A user registration/OTP request can send one under the existing provider rules. This entry preserves that integration; it does not establish live SMS delivery, physical hardware operation, or production readiness.

`npm.cmd run build:official` builds the kiosk with both HTML entries. The official entry is emitted at `apps/kiosk/dist/official/index.html`. Hosting must forward the existing `/local-api` endpoints to the authenticated local API, as required by the original kiosk.
