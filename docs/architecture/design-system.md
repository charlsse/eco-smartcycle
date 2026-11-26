# E.CO SmartCycle touchscreen design system

Updated 2026-11-08 for the machine-inspired frontend redesign. The Phase 8 backend, sessions, SQLite persistence, transaction authority and hardware contracts remain unchanged.

## Identity

The supplied physical machine reference informs the green/yellow leaf mark, forest-green framing, white surfaces and yellow primary idle action. The original local SVG mark is an interpretation, not a certified replacement for a supplied official vector logo. The existing Barangay Cembo PNG is preserved. The machine image shows a separate rejected-bottle slot; the application's established single-opening contract takes precedence. Both animated paths still use one opening.

Name: **E.CO SmartCycle**. Description: **Smart PET Bottle Recycling and Rewards System**. Tagline: **Recycle Today, A Cleaner Cembo Tomorrow.** All new promotional copy has English and Filipino versions.

## Tokens and components

`apps/kiosk/src/tokens.css` owns the semantic palette:

| Token | Color | Use |
| --- | --- | --- |
| Green dark | #075C36 | Brand, strong text, primary buttons |
| Green | #008F4C | Supporting interactive emphasis |
| Leaf | #58B947 | Decorative leaf and machine livery |
| Yellow | #F5D547 | Fixed idle CTA and graphic accents |
| White | #FFFFFF | Main surfaces |
| Soft green | #F2F8F3 | Secondary panels |
| Ink | #18352A | Headings and body text |

System fonts require no downloads. Forest green is used for small white-on-green labels to preserve contrast. The minimum interactive height remains 56px; idle Start is 80px. Focus rings, keyboard use, pressed feedback and native dialog focus behavior remain available.

`BrandMark`, `Brand`, `Partner`, `LanguageSwitcher`, `TouchButton`, and `ScreenLayout` provide the shared identity. QR identification has a distinct framed identification icon and scanner panel; that icon is decorative, not a generated real QR credential. Actual QR-reader integration remains unconfigured. Resident balances retain explicit mock labels. Bottle displays use restrained phase borders: green for confirmed deposit, amber for retrieval, warm error treatment for faults. Transaction panels distinguish pending, mock-confirmed and mock-declined outcomes using text and border/background treatment, never color alone.

## Automatic idle display

`IdleScreen` and `i18n/attract.ts` implement five slides: welcome, how it works, rewards, planned technology, and community participation. Every six seconds the next slide moves horizontally into view while the previous slides out over 650ms. Index wraps from five to one. The fixed action area sits outside the animated viewport, so Start works during transitions. There are no slide arrows, pagination, counters, swipe handlers, scrollbars or manual carousel controls. Existing language and diagnostic controls are retained outside the promotional viewport.

Carousel state is local to the idle component. Leaving idle unmounts it and clears its timer/listener; safe return starts from the first slide. A hidden document pauses the timer and resumes a fresh interval when visible. Reduced-motion preference keeps the current slide stationary and disables decorative animation. Known local/central unavailability replaces promotions with service guidance and stops the timer. Active session and maintenance screens never mount the carousel. Health is diagnostic, not evidence of physical readiness; the existing health fetch is not continuous monitoring.

No autoplay announcement region is used: screen readers are not interrupted every six seconds. The main start button remains outside moving content. Tapping noninteractive idle space retains the existing start behavior.

## Truthful information and safety

All real hardware remains locked. Technology slide text explicitly describes planned, unverified capabilities. Rewards slides invent no rates or available stock; confirmed physical deposit and central confirmation remain separate. Frontend animation never issues a command or awards points. Sessions, cancellation, operation timeouts, safe reset and mock central synchronization retain their previous ownership and implementation.

Summary and in-app maintenance remain labeled previews; no live receipt or maintenance backend was invented. The standalone deployment maintenance page shares the palette and retains its operational warning. Production builds still hide simulation controls.

## Responsive verification

Landscape targets are 1920×1080, 1366×768 and 1280×800. Short-height rules compact spacing without shrinking touch targets. Narrow screens may stack and scroll. See the [redesign report](../ui-redesign/report.md) and [screenshots](../ui-redesign/screenshots/README.md) for actual test results and remaining limits. Final Filipino wording and physical touchscreen/DPI behavior still need owner/operator review.
