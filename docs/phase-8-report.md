# Phase 8 — testing, deployment preparation and polish

Verified on 2026-10-30 in the Windows development workspace. Phase 8 stops at a tested prototype and deployment preparation; no services, firewall settings, drivers or physical hardware were activated.

## Implemented

- Automated screenshots and layout assertions for all three requested viewports: 1920×1080, 1366×768 and 1280×800. The audit checks document overflow, visible controls, and at least 56px control height. Reduced motion makes screenshots stable without inventing hardware events.
- Fixed the short-screen local API error layout, improved error wrapping, inset the idle machine label, and aligned rejected-bottle retrieval with the single shared opening. Existing white, green and yellow styling remains.
- Added a standalone bilingual deployment maintenance page with no API calls or resume controls. Server-side admission blocking must accompany this page.
- Production health requests always use the serving origin, regardless of a development environment URL. Device credentials remain server-side.
- Expanded mock central integration coverage to all three viewports and isolated fixture cleanup between runs.
- Added a SQLite backup utility using the SQLite backup API, integrity checks and exclusive destination creation. Tests verify committed WAL content and refusal to overwrite backups or the source.
- Prepared loopback Nginx/PHP-FPM configuration and a gateway systemd service example, plus Windows IIS/FastCGI guidance. These are reviewable templates, not installed services.

## Actual verification results

| Check | Result |
| --- | --- |
| Frontend TypeScript | Passed |
| Frontend ESLint | Passed |
| Vitest | 63 tests passed in 8 files |
| Production build | Passed; JS 413.66 kB / 132.93 kB gzip, CSS 21.61 kB / 5.71 kB gzip |
| Laravel migrations | All four migrations applied |
| Laravel tests | 38 passed, 338 assertions |
| Laravel Pint | Passed |
| Python pytest | 30 passed, including SQLite backup tests |
| Isolated browser workflows | 48 passed across three viewports |
| Mock central integration | 3 passed, one per viewport |
| Python → Laravel → React integration | 1 passed |
| Built frontend checks | 5 passed: production scanner lock, same-origin health request, three maintenance layouts |

The production browser runner checks built assets; it does not validate Nginx, IIS or PHP-FPM. The health regression verifies request routing, not target-server availability. Test servers used isolated databases and private credentials. Harmless Node color-environment warnings appeared; no final test failures remained.

Early visual runs found an incorrect test locator and real 1366×768 overflow when the local API failure message appeared. The locator and layout were corrected and the full browser suite passed afterward. Screenshot timing was stabilized with reduced motion. No runtime dependencies were added.

## Screenshots and workflow coverage

The [48-image gallery](phase-8/screenshots/README.md) includes idle, Filipino idle, QR, actual mock resident welcome, insertion, inspection, gate pending, accepted, rejected, local offline, central offline, summary previews, maintenance previews and the deployed maintenance page. Representative rendered images were inspected directly for spacing, control placement, logo placement and the shared opening; automated checks cover all three resolutions.

The [manual verification checklist](phase-8/manual-verification.md) maps all 20 requested workflow cases to automated evidence and target-machine checks. Existing transition, backend, journal and integration suites cover invalid QR, multiple bottles, duplicates, absent deposit confirmation, removal, faults/disconnects, timeout, durable pending work and retry without duplicate credits. Recovery tests exercise persisted state and simulated restart; an actual operating-system reboot or power-loss test was not performed.

The session summary remains a clearly labeled design preview, not a live end-of-session receipt. Safe completion/return to idle is functional and tested. The existing in-app maintenance view is also a preview; the new static deployment page is separately tested. Neither page proves that physical machinery is safe.

## Real versus simulated

Real software behavior includes Laravel validation/authorization, SQLite transactions and outbox persistence, event correlation, duplicate rejection, Python journal recovery, browser state transitions, and local mock-service synchronization. Resident identities, balances, rewards, physical confirmations, transport and central responses remain explicitly simulated. SQLite is not an authoritative resident points ledger. No approved reward conversion rate, actual cloud backend, serial integration or physical PET detection is claimed.

Production builds intentionally disable development QR/hardware controls. The production hosting profile is a locked display/maintenance deployment, not a real bottle-accepting service. Running the complete demonstration still requires the documented local mock profile.

## Deployment and outstanding verification

Follow the [Windows/Linux deployment runbook](deployment/phase-8.md) for runtime dependencies, private configuration, loopback exposure, production-capable serving, automatic startup, restart policy, logs, browser kiosk launch, safe shutdown, SQLite backup/recovery and updates. Follow [manual verification](phase-8/manual-verification.md) on the compact computer before handover.

Nginx/FPM and IIS templates must be syntax-checked and integration-tested on the selected OS, including host/origin restrictions, protected-route authorization, maintenance admission blocking and browser reload behavior. OS permissions, service accounts, driver installation, kiosk lockdown, reboot startup, backup restoration, disk-full behavior and actual touch/DPI settings remain target-machine tasks. No system-level changes were made here.

Physical integration still requires a confirmed QR reader interface, verified ESP32 firmware/port/baud/framing, wiring/power/servo specifications, calibrated load cell/HX711, detection and bin-capacity sensors, and sensor-supported gate/deposit/removal confirmations. Confirm the safe gate default, watchdog, interlocks and emergency stop behavior. Weight alone cannot establish material eligibility. Review the [firmware verification checklist](hardware/firmware-verification.md), resolve sensor gaps, and obtain explicit physical testing approval before enabling any real transport. Then perform supervised fault/recovery tests with motor replay disabled. Real central identity/reward authorization is separate future work.

## Main files

- UI: `apps/kiosk/src/styles.css`, `apps/kiosk/src/components/RecyclingIllustration.tsx`, `apps/kiosk/src/components/BottleMachineAnimation.tsx`, `apps/kiosk/src/api/client.ts`, `apps/kiosk/public/maintenance.html`.
- Verification: `tests/browser/visual-audit.spec.ts`, `tests/central-browser/sync.spec.ts`, `playwright.central.config.ts`, `tests/production/maintenance.spec.ts`, `tests/production/health.spec.ts`.
- Operations: `scripts/backup-sqlite.py`, `apps/hardware-gateway/tests/test_backup.py`, `deployment/nginx/*.example`, `deployment/linux/smartcycle-gateway.service.example`.
- Documentation: this report, the deployment runbook, manual checklist and screenshot gallery; root README and architecture links.
