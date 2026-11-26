# E.CO SmartCycle system workflow

This document describes the implemented resident-linked software workflow as of November 9, 2026. OTP delivery, bottle events and central confirmations currently support a development demonstration. Real SMS delivery, physical deposits and redeemable rewards have not been verified or enabled. QR linking and synchronization require their explicit development configuration.

## 1. System components

| Component | Local address | Responsibility |
| --- | --- | --- |
| Resident Portal | `http://127.0.0.1:5174` | Registration, mobile sign-in, QR claim, dashboard, profile and transaction history |
| Resident API | `http://127.0.0.1:8002` | OTP verification, resident sessions, account eligibility, QR ownership and resident ledger |
| Kiosk | `http://127.0.0.1:5173` | Session start, QR display, bottle progress and session completion |
| Local API | `http://127.0.0.1:8000` | Device authorization, bottle state validation, durable operations, transaction proposals and outbox |
| Python gateway | Optional separate process | Mock hardware transport; separate receive-only tools support future sensor commissioning |
| Private SQLite databases | Outside the public web root | Separate resident account/ledger storage and local machine operational storage |

```mermaid
flowchart LR
    R[Resident] --> P[Resident Portal\n5174]
    P -->|Session cookie and CSRF| A[Resident API\n8002]
    A --> RD[(Private resident database\nAccounts and ledger)]
    R --> K[Kiosk\n5173]
    K -->|Local proxy adds device credential| L[Local API\n8000]
    M[Development mock events] --> L
    G[Optional Python mock gateway] --> L
    L --> LD[(Local operational database\nEvents, transactions and outbox)]
    L -->|QR and ledger adapter\nresident-mock development mode| RD
    K -. Expiring QR link .-> P
```

The current in-process resident adapter accesses the private resident database on the same workstation. A device-authenticated HTTPS adapter exists for a hosted prototype but is not deployed. The resident browser does not control the machine or submit bottle measurements.

## 2. Resident journey

```mermaid
flowchart TD
    A[Open Resident Portal] --> B[Register or sign in with mobile number]
    B --> C[Request and verify six-digit OTP]
    C --> D{Valid OTP?}
    D -->|No| E[Show error or expiry\nRetry within server limits]
    E --> B
    D -->|Yes| F[Authenticated resident session]
    F --> G{Approved for development linking?}
    G -->|No| H[Account remains pending\nTrusted development approval required]
    G -->|Yes| I[Start kiosk session and scan QR]
    I --> J[Confirm account link in portal]
    J --> K{Link valid and unused?}
    K -->|No| I
    K -->|Yes| L[Kiosk activates resident session]
    L --> M[Run bottle processing workflow]
    M --> N[Persist confirmed deposit and queue proposal]
    N --> O[Run central synchronization]
    O --> P[Portal shows pending, confirmed or rejected result]
    P --> Q[Continue after safe reset or finish session]
```

1. **Register or sign in.** The resident enters a Philippine mobile number. The server normalizes it and creates a session-bound OTP challenge. The six-digit code expires after five minutes and permits five incorrect attempts. Current mock delivery sends no SMS; an authorized local operator retrieves the code using the private CLI.
2. **Verify the account session.** A correct OTP establishes authentication and rotates the session ID. New accounts remain pending. Development approval is a separate trusted operation; mobile verification alone does not approve QR linking or establish real-world identity.
3. **Start and link the kiosk.** The kiosk requests a QR link through the authorized Local API. The resident opens the link, signs in if necessary and explicitly claims it. The token expires after 120 seconds and can be claimed only once. The kiosk polls for the result and binds its session to that resident, with a ten-minute development admission window.
4. **Process a bottle.** The Local API validates the event sequence described below. The kiosk displays the server's committed state. Current events are simulated, including events named as physical confirmations.
5. **Save and synchronize.** An eligible deposit confirmation creates an immutable local transaction and outbox entry. With a configured demonstration rate, the proposal awaits central confirmation. An unset rate leaves it awaiting configuration, without invented points.
6. **View the result.** The sync worker submits the proposal to the configured authority adapter. The resident ledger shows pending, confirmed or rejected results. Only an explicit authority confirmation produces confirmed demonstration points. Refreshing the portal retrieves the updated ledger.
7. **Continue or finish.** Another bottle requires a confirmed safe reset. A session can finish safely when no unresolved operation remains; ending during an operation preserves it until recovery completes.

If the resident scans while signed out, the portal can retain the QR token in memory during inline OTP sign-in. Reloading an unclaimed link requires another scan.

## 3. Bottle processing and recovery

```mermaid
flowchart TD
    W[WAITING] -->|Bottle detected| D[DETECTED]
    D -->|Measurement received| I[INSPECTING]
    I --> V{Validation result}
    V -->|Rejected| R[REJECTED\nNo reward transaction]
    R --> RM[Resident removes bottle\nRemoval confirmation required]
    RM --> SR[Request safe reset]
    V -->|Accepted| E[ELIGIBLE]
    E -->|Accept command acknowledged| G[GATE_OPERATING]
    G -->|Independent gate-open confirmation| O[Gate open confirmed]
    O -->|Deposit confirmation| C[DEPOSIT_CONFIRMED]
    C --> T[Commit transaction and outbox\nCount deposit once]
    T --> SR
    SR --> S{Correlated reset confirms\nopening clear, gate closed,\nmechanism idle and bin available?}
    S -->|Yes| W
    S -->|Missing or timeout| X[ERROR\nBlock new processing]
    F[Bin full, device fault,\ndisconnection or deadline expiry] --> X
    X -->|Resolve fault and request recovery| SR
```

Weight is an observation, not proof that a bottle is PET or eligible. Command acknowledgment is not proof that the gate opened. Gate opening is not proof that a bottle was deposited. Each confirmation has its own event; animation completion and elapsed time cannot create a successful transaction.

The Local API checks device, session, operation, event ID, sequence, timestamp and allowed state transition. Duplicate events cannot count a bottle twice. Confirmation deadlines lead to an error rather than assumed success. A previously committed deposit remains recorded if a later reset fails.

## 4. Transaction and points workflow

```mermaid
flowchart LR
    A[Validated eligible deposit] --> B[Atomic local commit\nEvent, measurement, state,\ntransaction and outbox]
    B --> C{Demo rate configured?}
    C -->|No| D[Awaiting configuration\nNo assumed points]
    C -->|Yes| E[Pending confirmation\nProposed points only]
    E --> F[Sync worker sends frozen proposal]
    F --> G{Authority decision}
    G -->|Pending or unavailable| H[Remain pending\nRetry synchronization]
    G -->|Confirm| I[Store mock receipt\nConfirmed demonstration points]
    G -->|Reject| J[Rejected\nNo confirmed points]
    I --> K[Resident dashboard and history]
    J --> K
    H --> K
```

The resident authority validates device/session/resident ownership and evidence correlation. It calculates points using its own configured test rule, rather than trusting points supplied by a browser or accepting the local proposal as authoritative. Repeating the same valid submission returns the same receipt without duplicate credit; changing a previously submitted payload conflicts.

The outbox preserves work awaiting synchronization. Browser reloads do not erase committed local transactions. Server state supports recovery of unresolved sessions; it never invents events that failed to reach the server. Existing proposals are not automatically repriced when configuration changes.

Rewards currently return an empty catalog, and redemption requests are rejected. Confirmed mock points are not redeemable rewards.

## 5. Starting the local software

From the project root, run:

```powershell
node scripts/dev-local.mjs
```

Keep the terminal running. The launcher starts missing services, reuses healthy ones and checks their expected endpoints. It does not start physical hardware or automatically run every synchronization/gateway task.

Open the resident portal at `http://127.0.0.1:5174` and the kiosk at `http://127.0.0.1:5173`. If registration shows **Account services are unavailable**, check that the Resident API is running on port 8002 and can access its existing private database. Starting only the frontend is insufficient.

These loopback addresses work on the workstation. On a phone, `127.0.0.1` refers to the phone itself; real phone QR access requires the separate HTTPS hosting setup and validation.

## 6. Current implementation versus planned physical system

| Stage | Current implementation | Remaining physical or production work |
| --- | --- | --- |
| Mobile authentication | OTP workflow with mock delivery; disabled Twilio adapter | Approved provider setup and observed real delivery |
| Account linking | Expiring single-use QR and development account approval | Hosted HTTPS access and actual phone validation |
| Detection and measurement | Validated mock events; sensor diagnostic firmware candidate | Board configuration, compilation, calibration and measured sensor evidence |
| Acceptance and gate movement | Software state machine and explicit simulated confirmations | Approved material policy, safe mechanics, real firmware and independent feedback |
| Deposit recording | Durable local transaction and outbox | Authenticated physical evidence and hardware recovery validation |
| Points | Pending/confirmed/rejected development ledger | Approved real points policy and production authority |
| Rewards | Disabled | Inventory, debit, redemption and fulfillment rules |

## References

- [Resident portal architecture](architecture/resident-portal.md)
- [Mobile authentication and mock OTP setup](deployment/mobile-authentication.md)
- [Local transaction persistence and recovery](architecture/local-transactions.md)
- [Prototype integration and physical prerequisites](prototype-integration.md)
- [Recorded verification results](resident-portal/verification.md)
