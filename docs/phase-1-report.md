# Phase 1 completion report

Verified on 2026-10-28. Work stops at the project foundation.

## Implemented

- npm workspace monorepo containing a strict TypeScript React/Vite diagnostic frontend, Tailwind, Motion, Lucide, ESLint, Vitest, and React Testing Library.
- Laravel 13.39 API with SQLite, `GET /api/health`, exact-origin CORS, environment examples, rotating logs, and PHPUnit tests. Only the health application route is registered. PHP dependency resolution targets 8.3; the compatible isolated execution runtime is PHP 8.5.12.
- Runtime-validated typed health client with timeout, cancellation, unavailable/degraded states, and retry.
- Independent Python package with validated environment configuration, logging, lifecycle transport abstraction, mock-only startup, shutdown handling, and pytest.
- Shared versioned health schema; architecture diagram; development, hardware, and deployment notes; ignored environment/runtime/database files; source-tree Apache access denied by `.htaccess`.

## Important files

- `apps/kiosk/src/App.tsx`, `src/api/client.ts`, `vite.config.ts`, `tsconfig.json`
- `apps/local-api/app/Http/Controllers/HealthController.php`, `routes/api.php`, `config/cors.php`, `.env.example`, `composer.json`, `composer.lock`
- `apps/hardware-gateway/pyproject.toml`, `src/smartcycle_gateway/{config,transport,service,__main__}.py`, `requirements-dev.lock`
- `packages/contracts/schemas/v1/health.schema.json`, `packages/contracts/src/index.ts`
- Root `README.md`, `ARCHITECTURE.md`, `package.json`, `package-lock.json`, `eslint.config.mjs`, `playwright.config.ts`
- `docs/deployment/development.md`, `docs/hardware/README.md`, `docs/architecture/decisions.md`

## Actual checks

| Command/check | Result |
| --- | --- |
| `npm.cmd run build` | Passed: TypeScript compilation and Vite production bundle |
| `npm.cmd run typecheck` | Passed |
| `npm.cmd run lint` | Passed after correcting root config location and generated-output exclusions |
| `npm.cmd test` | 9 passed across 2 files |
| `php artisan test` | 6 passed, 24 assertions; real in-memory SQLite, degradation, CORS, preflight, read-only route |
| `php vendor/bin/pint --test` | Passed |
| `composer validate --strict` | Passed |
| `composer check-platform-reqs` | Passed on PHP 8.5.12 |
| `php artisan config:cache` / `config:clear` | Both passed; configuration left uncached for development |
| `php artisan route:list` | Only GET/HEAD `api/health` registered |
| `.venv/Scripts/python.exe -m pytest apps/hardware-gateway/tests` | 8 passed; mock startup, config rejection, lifecycle error cleanup |
| `.venv/Scripts/python.exe -m smartcycle_gateway --once` | Exit 0, mock-only startup and shutdown logs |
| `npx.cmd playwright test` (also available as `npm.cmd run test:browser`) | 6 passed in installed Chrome: real API connectivity/retry/layout and intercepted network failure, at all three required viewport sizes |
| Live HTTP `GET http://127.0.0.1:8000/api/health` | 200; `status=ok`, `database=connected`, using the file-backed local SQLite database |
| npm dependency installation audit / Composer update audit | No advisories reported at installation time |

## Failures encountered and resolved

- XAMPP PHP 8.2 was incompatible. Downloaded the official portable PHP 8.5.12 build into ignored `.tools`, verified its published SHA-256, and enabled required extensions. XAMPP remained unchanged.
- Windows `python` alias failed. Used the existing real Python 3.14.4 interpreter to create the project virtual environment.
- Initial sandbox npm lookup could not reach the registry; network-enabled package installation succeeded.
- ESLint initially could not find configuration for the sibling contracts package, then included generated assets after moving configuration. Root configuration and recursive output exclusions fixed both failures.
- One initial CORS assertion incorrectly expected the allow-origin header to be absent for a foreign origin. Laravel's single-origin configuration emits the fixed allowed origin; the corrected test verifies that value, which browsers reject for the foreign origin. Browser-to-API connectivity also passed.
- One initial `artisan test` invocation from the monorepo root could not locate PHPUnit. Running from `apps/local-api`, as documented, passed.
- Composer emitted nonfatal uninstall-event warnings while removing unused skeleton packages. Dependency update completed; strict validation, discovery, platform checks, and application tests passed afterward.
- Playwright emitted harmless conflicting color-environment warnings; all six checks passed.

No remaining failing checks were observed.

## Scope and limitations

The gateway alone is mock-only and does not produce deposit events. The health API and SQLite connection are real. No hardware operations, serial connection, firmware, resident authentication, transactions, point awards, synchronization, cloud integration, or resident portal exist. The network-failure browser tests intercept requests solely within the test browser.

The diagnostic UI is not the full kiosk design. English/Filipino flows, official seal/logo, owner design references, attract animation, and hardware-synchronized bottle animation await a later phase. Viewport tests verify fit and connectivity, not physical touchscreen behavior or actual screen resolution.

Hardware specifications, transport, independent deposit confirmation, scanner, cloud URLs/credentials, and approved Eco-Points rates remain unresolved; see the hardware notes. Health does not prove storage durability, physical readiness, or cloud balances. Runtime PHP 8.3 execution was not tested, although the lockfile resolves against 8.3.0. Production deployment and service supervision are not configured.

No Git repository or commits were created. Secret-bearing local `.env` files, SQLite files, logs, dependencies, and portable runtimes are excluded by ignore rules. Example environment files contain no generated application key.

## Run and manually verify

Follow [development setup](deployment/development.md) and the three terminal commands in [README](../README.md). Open `http://127.0.0.1:5173`, confirm the API/SQLite status, retry after stopping/restarting the API, and run the gateway with `--once` to confirm hardware-free startup. Do not use the XAMPP `/SmartCycle` URL.
