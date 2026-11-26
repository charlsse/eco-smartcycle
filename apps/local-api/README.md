# Local kiosk API

Laravel 13 API-only foundation. See [root README](../../README.md), [setup](../../docs/deployment/development.md), and [architecture](../../ARCHITECTURE.md).

Run PHP and Composer commands from this directory with PHP 8.3+ and PDO SQLite enabled. The API provides public health checks and device-authenticated `/api/v1` routes for sessions, QR linking, validated mock events, durable transactions, recovery and synchronization. See [API v1](../../docs/architecture/local-api-v1.md).

The separate `apps/central-api` bootstrap reuses this Composer runtime and shared services for resident OTP authentication and the development ledger. It has its own environment, routes and private storage. Real hardware and redeemable rewards remain disabled.

For the prepared workstation, run `node scripts/dev-local.mjs` from the repository root to start or reuse all four development services. The original health-only foundation is documented in the historical [Phase 1 report](../../docs/phase-1-report.md).
