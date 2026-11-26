# Repository cleanup and stability audit — 2026-11-09

## Scope and recovery checkpoint

Controlled maintenance of `C:\xampp\htdocs\SmartCycle`; no rebuild, dependency upgrade, authentication bypass, hardware activation, database reset or key regeneration. There is no root Git repository, so pre-existing changes cannot be distinguished from a committed baseline. The verified backup is the recovery baseline.

Private backup: `C:\Users\Charles\AppData\Local\SmartCycle\audit-backups\20261109-152055-source-state`.

- `private-source-state.zip`: 129,139,844 bytes; SHA-256 `aae2d81672e1faf2749552b43320839f58bea36bf9c8f4137aef1c984d04dfd2`.
- All 1,167 archive entries were read back and verified against their SHA-256 manifest.
- Includes 98 SQLite backup-API snapshots, each passing `PRAGMA integrity_check`, with original-path mappings in the private manifest.
- Covers application source, ignored operational configuration, private state, tools, existing recovery evidence and lockfiles. Installed `node_modules`, Composer `vendor` and Python `.venv` are excluded and preserved in place. This is not a full disk image or an atomic cross-service snapshot.
- An earlier dependency-inclusive copy was stopped because it was slow. Its incomplete archive is retained outside the project and must not be used for recovery.

No backup or secret values are included in this report. See [maintenance and archive hygiene](repository-maintenance.md) for private restoration and public source-release boundaries.

## Inventory and classification

Initial recursive inventory: **26,701 files, 590,775,090 bytes** (590.78 MB; 563.41 MiB). These are logical file sizes, not allocated disk usage; Windows workspace junctions may expose files through more than one path.

Final inventory: **26,919 files, 570,692,735 bytes** (570.69 MB). Net logical size reduction: **20,082,355 bytes (20.08 MB)**. Gross removal of pre-existing disposable files: **36,460,732 bytes (36.46 MB), 25 files**. New isolated verification databases/logs and the repaired workspace junction offset part of that reduction and increase the logical file count. They are retained as private verification evidence rather than deleting databases to improve the totals. The external private backup is additional disk usage and is excluded from both project totals.

| Major directory | Initial files | Initial bytes | Decision |
| --- | ---: | ---: | --- |
| `node_modules` | 15,335 | 248,491,442 | Preserve installed dependencies; repair missing workspace link |
| `.tools` | 548 | 242,078,291 | Preserve PHP, caches needed offline, fixture databases, credentials and checkpoints; remove only verified duplicate installer |
| `apps` | 10,576 | 86,811,516 | Preserve all applications, runtime state and installed dependencies; remove disposable source-side caches |
| `docs` | 188 | 13,084,485 | Preserve architecture, phase reports, screenshots and evidence; correct current instructions |
| `tests` | 13 | 45,405 | Preserve suites; correct one historical test's description and admission assertion |
| `packages` | 11 | 43,727 | Preserve shared contracts and schemas |
| `scripts` | 6 | 16,982 | Preserve startup, isolated test runners and SQLite backup tool |
| `deployment` | 8 | 9,784 | Preserve loopback, HTTPS prototype and service templates |
| `firmware` | 3 | 6,754 | Preserve uncompiled sensor candidate, pin-map template and requirements |

All requested areas were reviewed through their file inventory, manifests, entry points, references, documentation and available tests. This is not a claim of a line-by-line security audit of third-party dependency code.

**Essential:** application source, interfaces, migrations/schema, lockfiles, installed dependencies/toolchains, private environments, databases/journals, runtime sessions, active logs, outboxes, calibration/firmware, mocks and historical evidence.

**Regenerable:** source-side Python bytecode/pytest caches and PHPUnit result caches. Active Vite caches and build outputs were retained because development/preview services use them.

**Confirmed redundant:** `.tools/php.zip`; all 78 archive entries matched the installed files byte-for-byte before removal.

**Uncertain or retained historical material:** old isolated test directories, preview components, reference controllers and repeated screenshots. Fourteen identical-image groups containing 34 documentation images were found, but their historical evidence roles justify preservation. No dependency or source module was deleted merely because a direct runtime import was absent.

## Executed cleanup and corrections

| Removed category | Pre-existing files | Bytes | Evidence |
| --- | ---: | ---: | --- |
| Duplicate PHP installer | 1 | 36,310,917 | All 78 extracted files match; portable PHP remains installed and verified |
| Python bytecode and pytest caches | 22 | 142,554 | Generated source/test caches; installed virtual environment excluded |
| PHPUnit result caches | 2 | 7,261 | Generated test ordering/result metadata |
| **Total** | **25** | **36,460,732** | Explicit file paths checked to remain inside this workspace |

Cache files recreated by regression testing are disposable again; they are not counted as additional unique pre-existing removals. Build and test runners also refresh their own generated outputs, including hashed bundle filenames; those replacements are not manual cleanup deletions. No active logs, runtime sessions, journals, transaction queues, backups or original screenshot evidence were targeted.

Other changes:

- Repaired the missing resident-portal workspace link with offline `npm install --ignore-scripts --no-audit --no-fund`. No dependency versions changed; all three dependency lockfiles remain byte-identical to the backup.
- Removed an embedded byte-order mark from `ResidentFlow.tsx` that caused ESLint to fail. Moved the unchanged development-only linking flag into the existing session configuration module, resolving the component Fast Refresh warning.
- Formatted the existing prototype PHP test file to satisfy Pint; assertions and application behavior are unchanged.
- Updated the legacy deep-link browser test to assert visible QR admission/idle screens rather than claiming obsolete placeholders are rendered. Hash text alone is not treated as proof of authorization.
- Expanded `.gitignore` for Python/PHP/Vite caches, database sidecars and private key/token/environment files. A temporary ignore-rule fixture confirmed private samples are ignored and source, migrations and example environments remain eligible.
- Corrected the root startup instructions to use all four services, marked old kiosk-only descriptions as historical, corrected the obsolete health-only API README, and updated resident architecture descriptions for OTP, mobile changes and separately gated device routes.
- Added [maintenance guidance](repository-maintenance.md). Raw filesystem ZIP creation does not respect `.gitignore`; private recovery backups must never be published as source archives.

No speculative runtime optimization was made. Frontend bundle sizes remain approximately 441.99 kB for kiosk JavaScript and 248.31 kB for resident JavaScript before gzip. Disk cleanup is the measured improvement; no runtime speedup is claimed.

## Verification record

| Check | Baseline | Post-cleanup |
| --- | --- | --- |
| Kiosk TypeScript/Vite build | Passed | Passed |
| Resident TypeScript/Vite build | Passed | Passed |
| Kiosk unit suite | 62 passed | 62 passed |
| Local Laravel API | 38 tests, 338 assertions passed | 38 tests, 338 assertions passed |
| Resident API, OTP and prototype suite | 21 tests, 151 assertions passed | 21 tests, 151 assertions passed |
| Python gateway/commissioning/backup suite | 34 passed | 34 passed |
| Kiosk ESLint | 1 error, 1 warning | Passed with no warnings |
| Targeted PHP Pint | Existing prototype test formatting failure | Passed |
| Kiosk browser suite | 51 passed across three resolutions | 51 passed across three resolutions in the final full run |
| Resident browser integration | Not repeated before cleanup | 2 passed |
| Central synchronization integration | Not repeated before cleanup | 3 passed |
| Gateway integration | Not repeated before cleanup | 1 passed |
| Production restrictions | Not repeated before cleanup | 5 passed |
| Dependency tree | Missing resident workspace link | `npm ls --depth=0` passed |

The first sandboxed browser attempt failed with local test-server connection resets/refusals. Repeating it with normal process access produced the successful 51-test baseline. An initial post-cleanup run passed 48 tests and failed the three new hash-normalization assertions; the test was corrected to check the rendered authorization boundary, then the entire 51-test suite passed. Application authentication was not changed to satisfy that assertion. Browser runners emit a harmless `NO_COLOR`/`FORCE_COLOR` warning; no final test failures remain.

Both operational databases passed read-only integrity checks. Table counts matched the verified pre-cleanup snapshots: nine resident database tables and fourteen local machine tables. Existing environment files and all dependency lockfiles were hash-checked unchanged. No existing database was reinstalled, reseeded or migrated by this audit.

The four normal development services were present and healthy. Two final consecutive launcher invocations reused all four without duplication; isolated tests use separate fixture databases and ports. PHP's `artisan serve` wrapper and its actual HTTP child are expected process pairs, not duplicate listeners. The PHP IDE language server is unrelated and was preserved.

All 152 pre-existing documentation PNGs were hash-verified against the backup. Eighteen overwritten captures were restored byte-for-byte after browser testing to preserve historical evidence. Relative documentation links were checked with no missing targets. Detailed current browser logs and cleanup manifests are retained privately in `.tools/cleanup-audit/`.

## Preserved boundaries and follow-up

All kiosk, resident portal, local API, resident API, gateway, ESP32, migration, deployment and test components remain. Mock fallback, OTP limits, Origin/CSRF enforcement, device authentication, idempotency, ledger ownership and hardware safety restrictions remain enabled as before. No source module or dependency was removed, and no installed dependency directory was cleared.

Remaining recommendations:

1. Initialize Git only after reviewing the private-file exclusions and staged content. This audit did not initialize a Git repository at the project root.
2. Define a deliberate retention policy for private fixture databases and operational logs. They were preserved because deletion could remove recovery or diagnostic evidence.
3. Treat old preview/reference components as a future dedicated deprecation task with documentation and coverage review, rather than deleting them opportunistically.
4. Review public-release staging separately from private backups. Ignore rules are a safeguard, not a secret scanner or archive filter.
5. Real SMS, phone-accessible HTTPS, physical sensing/actuation and redeemable rewards remain separate unverified work. Software regression tests do not certify physical operation.
