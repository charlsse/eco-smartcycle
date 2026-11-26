# Machine-inspired UI redesign — verification report

Implemented on 2026-11-08. This is a frontend redesign of the existing kiosk, not a new backend phase.

## Delivered

- Forest-green framing, original green/yellow leaf mark, updated tagline, reusable palette, refined controls and consistent screen surfaces inspired by the supplied physical machine reference.
- Five English/Filipino idle slides: welcome, recycling steps, Eco-Points, planned technology and community participation. Slides move horizontally every six seconds over a restrained 650ms transition and loop continuously. The yellow Start button remains stationary and immediately enters the existing QR flow.
- No carousel arrows, dots, counters, manual scrolling or swipe navigation. Existing language, preview and diagnostic controls remain available.
- Carousel timers/listeners are cleared when leaving idle. Safe return starts from the first slide; hidden documents pause cycling. Reduced motion keeps content stationary. Known service unavailability replaces promotions with connection guidance. Maintenance and active sessions do not mount promotional slides.
- Shared redesign across QR identification, resident welcome/balance, insertion/inspection, accepted/rejected/error states, transaction status, summary previews and maintenance. Pending, mock-confirmed and declined transaction styles retain their precise textual labels.
- Improved local machine illustration colors and leaf-inspired livery. The single shared bottle opening and event-driven animations remain intact.
- No added runtime dependencies, remote fonts, image downloads, serial access, cloud service or production credentials.

## Scope preserved

Laravel, database schemas, session controllers, scanner adapter, event contracts, gateway, transaction calculation and central synchronization implementation were not changed. Styling consumes existing phase/status values; it cannot confirm a deposit or award points. The reference image's separate rejected-bottle return slot was deliberately not copied because the established application contract requires one shared opening.

The QR illustration is an identification symbol, not a usable account credential. Real scanner hardware remains unconfigured. Summary and in-app maintenance remain labeled previews; a live completion receipt was not introduced. Existing safe completion and return to idle still work. The static deployment maintenance page received matching colors while retaining its warning and bilingual behavior.

## Verification

| Check | Actual result |
| --- | --- |
| TypeScript | Passed |
| ESLint | Passed |
| Frontend unit tests | 67 passed in 9 files |
| Laravel regression tests | 38 passed, 338 assertions |
| Python tests | 30 passed |
| Existing workflow plus carousel browser checks | 51 passed across three resolutions |
| Expanded carousel browser checks | 6 passed: 3 timer/navigation cases plus 3 real-time bilingual captures and loops |
| Mock central integration | 3 passed across all target viewports |
| Python / Laravel / React gateway integration | 1 passed, including ACK/deposit/reset and heartbeat recovery |
| Built frontend smoke checks | 5 passed |
| Build | Passed; JS 425.78 kB / 137.37 kB gzip; CSS 26.87 kB / 6.70 kB gzip |

The browser suite covers valid/invalid QR, protected navigation, session inactivity/extension/reset, accepted/rejected paths, same-opening removal, duplicates, missing deposit confirmation, safe cancellation, bin-full/device failures, local API failure, pending transaction persistence and origin/authentication protections. The built frontend checks retain the production simulation lock and same-origin health routing.

Carousel unit tests cover the six-second loop, start action on every slide, unmount cleanup, restart at the first slide, reduced motion and unavailable-state suppression. Browser tests separately exercise timer state/start navigation and real-time animated rendering. The real-time suite captures all five slides in both languages, checks bounds at each size, and observes the last-to-first loop. Screenshot checks do not substitute for a physical touchscreen or screen-reader audit.

During verification, a short-screen offline overflow was corrected without shrinking controls below 56px. Initial carousel screenshots used an accelerated test clock, which left outgoing Motion frames visible; these were replaced by captures using real animation timing. Initial strict TypeScript array-index errors were fixed before the passing build. No failure is represented as a pass.

## Screenshots

Browse the [78-image screen gallery](screenshots/README.md). It includes all five promotional slides in both languages at 1920×1080, 1366×768 and 1280×800, plus actual mock-session screens, offline states, summary/maintenance previews and the standalone maintenance page. Representative screenshots were opened and visually inspected for clipping, text wrapping, button placement, palette and the shared opening.

## Modified files

| Area | Files |
| --- | --- |
| Shared branding | `apps/kiosk/src/tokens.css`, `styles.css`, `components/BrandMark.tsx`, `components/Primitives.tsx`, `i18n/translations.ts` |
| Carousel and wiring | `apps/kiosk/src/screens/IdleScreen.tsx`, `i18n/attract.ts`, `App.tsx` |
| Processing/transactions | `apps/kiosk/src/components/RecyclingIllustration.tsx`, `BottleMachineAnimation.tsx`, `TransactionSummary.tsx`, `screens/BottleWorkflow.tsx` |
| Static maintenance | `apps/kiosk/public/maintenance.html` |
| Tests | `apps/kiosk/src/screens/IdleScreen.test.tsx`, `tests/browser/carousel.spec.ts`, `tests/browser/visual-audit.spec.ts` |
| Screenshot destinations | `tests/central-browser/sync.spec.ts`, `tests/production/maintenance.spec.ts` |
| Documentation | `README.md`, `docs/architecture/design-system.md`, this report and screenshot gallery |

A first run of the existing Phase 8 screenshot script refreshed some images in its historical folder before capture destinations were moved to `docs/ui-redesign/screenshots`. New redesign evidence is collected separately in that folder.

## Run and review

Use the existing [development setup](../deployment/development.md) or the isolated local demonstration started for this review at **http://127.0.0.1:5180**. The latter uses fresh ignored development storage under `.tools/ui-review-*`, with the current run path recorded in `.tools/ui-review/current-run.txt`. Existing databases and credentials were not overwritten. API port is 8010; Python mock gateway port is 8770. The gateway is standby in this direct on-screen simulation profile. Mock central confirmation is supplied by the existing local mock authority and sync worker.

Press F11 for fullscreen. Observe the five-slide loop, then Start → `DEMO-001` → Simulate QR scan → Continue to recycling. Use the existing development controls for detection, measurement, eligibility, acknowledgment, gate confirmation and physical deposit confirmation. Request recovery and confirm reset before the next bottle. For rejection, confirm bottle removal from the same opening before recovery/reset. Do not insert real bottles.

Reproduce checks from the repository root:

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

Run browser, central and gateway suites sequentially because their isolated ports are shared. Run `../../.tools/php/php.exe artisan test` from `apps/local-api` for backend checks.

## Remaining limits

All hardware and cloud identities/rewards remain simulations. No approved reward rate or stock availability is asserted by the carousel. The brand mark is an original reference-inspired SVG, not an official supplied vector asset. Physical sensor coverage, wiring, firmware and actual kiosk touchscreen/OS scaling still require verification. The existing API health hook reports its most recent check; it is not continuous hardware availability monitoring. Filipino copy and public-facing reward wording should receive owner review. Production hosting/service installation was not changed or validated by this redesign.
