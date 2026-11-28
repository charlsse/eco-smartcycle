# Current deposit boundary

USB observations never promote themselves to physical deposits or points. See [current deposit policy](docs/architecture/deposit-verification.md). Two-servo simulation is a separate non-actuating commissioning foundation; GPIO18/19 are proposed only. Account/QR, outbox and receipt boundaries are preserved. The older phase descriptions below are historical.

# Resident Portal extension (2026-11-08)

The separate resident frontend and isolated account API now exist. See [application boundaries, QR flow and deliberate production migration](docs/architecture/resident-portal.md) and [development/deployment instructions](docs/deployment/resident-portal.md). The Phase 7/8 architecture below remains the foundation; statements describing the portal as future work are historical. Existing mock authority and hardware restrictions remain in force.

# E.CO SmartCycle architecture - Phase 7

React displays committed local machine state. Laravel owns identification, session safety, validated bottle events, transaction proposals and the durable outbox. The Python gateway owns the proposed mock ESP32 transport, framing, heartbeat state and durable command/event journals. Real serial access and physical actuation remain locked.

The [Phase 7 central architecture](docs/architecture/central-api.md) extends this with a leased outbox worker and separate persistent mock authority. It defines shared account, QR verification, confirmed points, transaction, history, reward and device-registration contracts for a future resident portal. No real central deployment or portal UI exists yet.

With `CENTRAL_SYNC_ENABLED=true`, `CentralClient` verifies demo identity against that authority, and `smartcycle:sync` reconciles immutable submissions/receipts. The Phase 5 in-process confirmation command is disabled in this mode. Real sessions remain disabled, and pending local points never become confirmed merely because connectivity returns. See [setup/recovery](docs/deployment/phase-7.md).

```mermaid
flowchart LR
    R[React kiosk] -->|same-origin authenticated API| V[Loopback development proxy]
    V -->|private device credential| L[Laravel local API + SQLite]
    W[Trusted Laravel CLI watcher] -->|bind / inhibit / consume ordered events| G[Authenticated Python loopback gateway]
    L --- W
    O[Explicit trusted CLI commands] -->|mock acceptance/reset proposals| G
    G -->|mock bytes only| M[Mock ESP32 transport]
    M -->|proposed structured confirmations| G
    G -->|journal ID + cursor| W
    L -->|committed snapshots via polling| R
    L --> A[CentralClient / separate mock authority]
    Q[Leased sync worker] --> A
    Q --> L
    G -. locked serial interface .-> E[Future verified ESP32 firmware]
    L -. future synchronization .-> C[Central Laravel API / MySQL]
    P[Future resident portal] -. future identity/reward API .-> C
```

Solid connections exist in opt-in gateway mode. Dotted connections are unimplemented. The original direct frontend simulation remains available by default with `GATEWAY_ENABLED=false`; enabling gateway mode disables direct browser event, recovery and reconnect writes. No browser endpoint issues servo commands.

| Component | Responsibility |
| --- | --- |
| React kiosk | Touch UI, mock QR controls, bilingual status, proposed/confirmed points; authenticated serialized polling with ordering, deduplication and reconnection backoff |
| Local Laravel API | Device authorization/ownership, mock account lookup, session lifecycle, server-side state machine, transactions/outbox, gateway receipts/cursors/command outcomes |
| Laravel watcher / CLI | Authenticated local gateway client; metadata binding/inhibition; explicit mock acceptance/reset proposals with no automatic retries |
| Python gateway | Local-only protected API, message framing/validation, mock transport, one operation, heartbeat/timeout/recovery state, exclusive journal lease; no identity or points business logic |
| Local SQLite stores | Operational history, transport journals and cached mock receipts; never the authoritative resident points ledger |
| Mock central service | Fictional account and explicit pending/confirm/reject receipt behavior; no network cloud service |
| Future ESP32 | Verified sensor acquisition, mechanism interlocks, physical watchdog and only sensor-supported confirmations |
| Future cloud API | Authoritative real identities, Eco-Points and rewards; no URL/credentials invented |
| Future resident portal | Separate central-API client; shares contracts rather than kiosk UI or mechanical controls |

The physical design remains one shared opening. Eligibility, gate acknowledgments and animations do not prove deposit. Only a validated deposit-confirmed event can propose points; only an explicit mock-authority receipt confirms demonstration rewards. No approved conversion rate exists. Actual gate position is unverified; startup/fault behavior inhibits acceptance, with real low-level safety still requiring physical and firmware verification.

The local gateway API is development infrastructure bound to IPv4 loopback with a separate secret. Tokens stay out of React assets. Python rejects real-transport selection and the serial interface refuses open/read/write. Firmware implementation and hardware testing are separate, explicitly unapproved work.

See [Phase 6 setup/manual flow](docs/deployment/phase-6.md), [protocol/framing](docs/hardware/esp32-protocol.md), [firmware and sensor gaps](docs/hardware/firmware-verification.md), [local transaction rules](docs/architecture/local-transactions.md), and [verification report](docs/phase-6-report.md). Legacy health diagnostics remain available; health does not claim physical readiness or real cloud availability.

## Phase 8 deployment boundary

Production hosting serves built frontend assets through a loopback web server and forwards protected API calls to PHP-FPM/FastCGI with server-held device credentials. Health uses the same serving origin. The gateway remains loopback-only and mock-only; production browser simulation controls stay disabled. Maintenance requires server-side admission blocking as well as the static page. See the [deployment runbook](docs/deployment/phase-8.md) for Linux Nginx/PHP-FPM examples and Windows IIS guidance, and the [verification report](docs/phase-8-report.md) for tested versus pending deployment behavior.

