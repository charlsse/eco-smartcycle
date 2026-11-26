# Phase 8 acceptance checklist

Run only with mock hardware and fictional accounts. Use isolated test databases or an operator-approved demonstration dataset. Never use a physical bottle or motor during this checklist. Production builds intentionally disable simulated identification; interactive mock verification uses the development harness, not an unauthenticated production bypass.

Automated commands from the repository root:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run test:browser:isolated
npm.cmd run test:central:integration
npm.cmd run test:gateway:integration
npm.cmd run test:production
apps/hardware-gateway/.venv/Scripts/python.exe -m pytest apps/hardware-gateway/tests -q
```

From `apps/local-api`, run the compatible PHP runtime with `artisan test`, `vendor/bin/pint --test`, and `artisan migrate:status`. Run browser suites sequentially; they share isolated ports. Each runner retains its private SQLite databases and stops its children.

| Case | Manual action and expected result | Automated evidence |
| --- | --- | --- |
| 1. Startup | Start storage/API/gateway watchers, then browser. Health must report actual SQLite readiness; no real bottle availability is claimed. | Health, migration and HTTP tests |
| 2. Valid QR | Enter DEMO-001 in the labelled development scanner; see Demo and mock balance. | Session/browser tests |
| 3. Invalid QR | Try malformed/unknown demo identifier; no session begins. | Session and Laravel validation tests |
| 4. Accepted PET simulation | Detect, measure, mark eligible, ACK, confirm gate, then explicitly confirm deposit. No earlier step may count a deposit. | Bottle, gateway, transaction tests |
| 5. Rejection | Detect and reject; bottle and retrieval arrow remain at the shared opening. No points. | Bottle and screenshot audit |
| 6. Multiple bottles | Confirm/reset two mock deposits; count increments once per deposit. | Bottle browser test |
| 7. Duplicates | Repeat exact event/transaction ID; no double count/credit. Change payload under same ID; conflict. | Backend, gateway, central tests |
| 8. Missing deposit | ACK/open without deposit confirmation; timeout yields safe failure, zero new credits. | Bottle timeout and gateway tests |
| 9. Removal | Rejection blocks insertion until explicit removal and correlated safe reset. | Bottle/gateway tests |
| 10. Bin full | Inject bin_full; processing stops and needs safe recovery. | Bottle/gateway tests |
| 11. Sensor fault | Inject device failure; stopped state, no fabricated success. | Bottle/protocol tests |
| 12. Gateway loss | Stop mock heartbeat or disconnect; error latches. Reconnection alone never resets it. | Full gateway integration |
| 13. Central loss | Use offline/lost_ack mock mode; new sync-mode identity fails when offline; existing deposits stay pending. | Central backend/browser tests |
| 14. Pending recovery | Restart/reconstruct worker; preserve outbox/key/payload and recover expired lease. | Durable restart and central tests |
| 15. Sync success | Return authority to confirm; original receipt reconciles once and UI updates. | Three-size central integration |
| 16. Inactivity | Wait/advance demo clock; warning then safe session completion request. Occupied operation cannot silently clear. | Session/bottle tests |
| 17. Completion | End during processing; remain blocked until explicit safe reset; no deletion. | Bottle/API tests |
| 18. Idle reset | After safe completion, return to idle with resident details cleared. | Session/controller/browser tests |
| 19. Language | Switch English/Filipino on idle, identity, processing, errors and maintenance; controls remain usable. | Browser/central/production tests |
| 20. Restart/storage | Stop writers, back up all state, reopen with same release; inspect unresolved evidence and retry receipts without actuation. | File-backed restart, gateway journal, lost-ACK and WAL backup tests |

Visual review: inspect idle, QR, actual welcome, insertion, inspection, gate-pending, accepted, same-opening rejected, local/central offline, summary preview and deployed maintenance at 1920×1080, 1366×768 and 1280×800. Check typography, logo, white/green/yellow colors, no overlapping or clipped controls, 56px minimum control height, readable errors and no page scrolling. Repeat with OS scaling and touch input on the target; browser viewport tests cannot establish physical touch accuracy. Static audit screenshots use reduced motion to capture stable event states. Existing tests separately exercise normal animation completion and reduced-motion behavior.

Summary preview is not a real receipt. The standalone maintenance page is a real static deployment artifact but requires server-side admissions blocking to constitute maintenance mode. No OS reboot, power-cut, IIS/FPM install, real USB device, sensor or motor was tested here. Those are explicit target-machine sign-off tasks, not implied passes.

See [deployment runbook](../deployment/phase-8.md), [screenshots and report](../phase-8-report.md), and [physical integration checklist](../hardware/firmware-verification.md).
