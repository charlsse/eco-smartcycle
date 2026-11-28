## Current verification and safety policy

See [deposit verification](docs/architecture/deposit-verification.md), [selected hardware and two-servo simulation](docs/hardware/selected-components-and-servos.md), and [additive database preflight](docs/deployment/schema-preflight.md). USB passages are observations only and cannot earn points. Real actuation and material recognition remain uncommissioned. Historical phase reports below describe earlier behavior; retain them as evidence, not current acceptance policy.

## Admin console

Official SMS-connected kiosk: run `npm.cmd run dev:official` and open **http://127.0.0.1:5173/official/**. The local phone-free demo remains at **http://127.0.0.1:5173/**. See [official kiosk entry](apps/kiosk/official/README.md).

Open **http://127.0.0.1:8002/admin** after starting the system. Create your administrator with `../../.tools/php/php.exe artisan admin:create` from `apps/central-api`. Includes resident approval/suspension, device access controls, transaction search and CSV exports, system totals, and audit history. See [admin setup and boundaries](docs/deployment/admin.md).

Adviser-approved Figure 4 implementation, bottle-first phone QR flow, touchscreen keyboard, verification results and remaining activation gates: [implementation report](docs/approved-flow/report.md).

Prototype integration status, source checkpoint, disabled SMS/HTTPS adapters, sensor commissioning, and activation gates: [capstone report](docs/prototype-integration.md). No physical transaction or live SMS has been verified.

## Resident Portal

The public frontend is now `apps/resident-portal`, separate from the machine-only kiosk. Run `npm.cmd run dev:resident` for the portal or `npm.cmd run build:all` for independent builds. Account/QR services are restricted to development; real identity, rewards and hardware approval remain outstanding. See [setup and deployment](docs/deployment/resident-portal.md), [security boundaries](docs/architecture/resident-portal.md), and [verification](docs/resident-portal/verification.md).

# E.CO SmartCycle

The touchscreen UI now uses machine-inspired forest green, yellow and leaf branding, with five bilingual promotional slides that advance automatically every six seconds while idle. See the [redesign report](docs/ui-redesign/report.md), [design system](docs/architecture/design-system.md), and [screenshots](docs/ui-redesign/screenshots/README.md). Existing mock session, transaction and hardware safety behavior is preserved.

Phase 7 adds opt-in synchronization with a separate durable **mock central authority**: server-only authenticated clients, immutable submissions, bounded retries, idempotent receipts, connectivity/error reporting and pending-versus-confirmed UI updates. The subsequent Resident Portal extension is described above; real cloud integration remains unfinished.

Read the [Phase 7 setup](docs/deployment/phase-7.md), [shared central/portal architecture and contracts](docs/architecture/central-api.md), and [verification report](docs/phase-7-report.md). Run `npm.cmd run test:central:integration` for the isolated end-to-end mock flow. Gateway and central sync are independent opt-ins; existing development settings are preserved.

Phase 6 prepares the authenticated local Python gateway and proposed ESP32 contract. It includes durable event/command journals, heartbeat/reconnect behavior, explicit acknowledgments, safe recovery and ordered React state delivery. Real serial transport and physical actuation remain locked.

Read the [Phase 6 setup and manual mock flow](docs/deployment/phase-6.md), [proposed protocol](docs/hardware/esp32-protocol.md), [firmware/sensor verification checklist](docs/hardware/firmware-verification.md), and [verification report](docs/phase-6-report.md). Run the full isolated mock path with `npm.cmd run test:gateway:integration`.

The Phase 5 configuration below remains the default direct-simulation mode; enable gateway mode explicitly using the Phase 6 instructions.

Phase 5 adds validated Laravel sessions, bottle events, durable SQLite transactions and a persisted outbox. React advances from committed API snapshots. Eco-Points use an optional, clearly labelled demo rate; only an explicit mock-central receipt can confirm demonstration rewards. No real hardware or cloud synchronization exists.

Start with the [Phase 5 setup](docs/deployment/phase-5.md), [local API v1](docs/architecture/local-api-v1.md), [persistence architecture](docs/architecture/local-transactions.md), and [verification report](docs/phase-5-report.md). Earlier phase reports are historical.

```text
apps/
  resident-portal/       Independent public React application
  central-api/           Isolated development resident account API
  kiosk/                 React + TypeScript + Vite
  local-api/             Laravel 13 + SQLite
  hardware-gateway/      Python package, mock transport only
packages/contracts/      Versioned health, hardware-event and local API contracts
docs/
  architecture/          Decisions and boundaries
  hardware/              Mock limitations and unconfirmed hardware details
  deployment/            Development setup and verification
tests/browser/           Live browser/API smoke checks
```

Read [development setup](docs/deployment/development.md) for first-time installation and all test commands, [architecture](ARCHITECTURE.md) for the service diagram, and [Phase 1 results](docs/phase-1-report.md) for actual verification and limitations.

## Start this prepared Windows workspace

The prepared workspace already has migrations and private configuration. Start or reuse all four development services from the repository root and keep the terminal open:

```powershell
node scripts/dev-local.mjs
```

Open the Resident Portal at **http://127.0.0.1:5174** and the kiosk at **http://127.0.0.1:5173**. Their APIs use ports **8002** and **8000**, respectively. Starting only a frontend does not start its API. The launcher preserves healthy existing services and stops only its own services on Ctrl+C. See the [complete system workflow](docs/system-workflow.md).

For a new checkout, follow [resident setup](docs/deployment/resident-portal.md) and the [Phase 5 machine setup](docs/deployment/phase-5.md). Preserve existing databases and APP_KEY values; do not rerun installation or key generation on an existing deployment.

### Historical kiosk-only startup and phase descriptions

The commands and UI descriptions below document earlier phases. They do not start the resident account API, and screen-preview controls described here are no longer exposed by the current kiosk. Use the combined launcher above for the current application. Individual services can still be run in separate terminals when diagnosing a specific component:

```powershell
# Terminal 1: kiosk
npm.cmd run dev
```

```powershell
# Terminal 2: API (portable PHP is present in this workspace only)
Set-Location apps/local-api
../../.tools/php/php.exe artisan serve --host=127.0.0.1 --port=8000
```

```powershell
# Terminal 3: mock gateway; Ctrl+C stops it
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway
```

Visit **http://127.0.0.1:5173** for the idle screen. **TOUCH TO START** opens QR identification. In the development-only simulator, submit `DEMO-001` to welcome fictional resident **Demo** with **120 mock-confirmed Eco-Points**, then continue to Ready to Recycle. **Screen previews** in the footer opens all screen previews and local service diagnostics. The API endpoint is **http://127.0.0.1:8000/api/health**. If a server is already running, reuse it or stop it with Ctrl+C before starting another. Use these loopback URLs, not XAMPP's `/SmartCycle` path.

See the [Phase 2 report](docs/phase-2-report.md) for current results and the [design system](docs/architecture/design-system.md) for tokens, components, navigation, and research. All eight placeholders and both languages are available; machine availability remains demonstration-only.

Runtime directories, dependencies, environment files, database files, and logs are ignored. Keep `package-lock.json`, `apps/local-api/composer.lock`, and the gateway development dependency lock in version control. No repository initialization or commit was performed during setup.

Mock identification is validated by Laravel against an in-process mock central account service. The browser holds only display state; SQLite retains minimal resident references and durable operations. Device-scoped API authorization is required. Health success reports only local API/SQLite connectivity. Real resident authentication, hardware I/O and cloud services remain unimplemented.

See the [Phase 3 report](docs/phase-3-report.md) for current run/verification instructions and the [session architecture](docs/architecture/resident-session.md) for privacy and timeout rules. Sessions expire after 120 seconds of inactivity by default, with a 15-second warning. Cancel/end clears identity and balance. Production builds disable the simulated scanner.

Current workflow: after demo identification, Continue opens the simulated bottle machine. Use the clearly labeled development controls to send each hardware event. Gate acknowledgment alone never counts a deposit. Cancellation during processing waits for explicit safe recovery. See the [Phase 4 report](docs/phase-4-report.md) for exact accepted/rejected test sequences and results, and the [bottle state machine](docs/architecture/bottle-workflow.md) for safety and protocol boundaries.

Phase 8 verification and deployment preparation: [results and limitations](docs/phase-8-report.md), [Windows/Linux deployment runbook](docs/deployment/phase-8.md), [manual workflow checklist](docs/phase-8/manual-verification.md), and [48 screenshots](docs/phase-8/screenshots/README.md). Production hosting keeps real acceptance disabled until physical and identity integration is verified.

