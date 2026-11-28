# Preserve and upgrade resident SQLite

Take a consistent SQLite backup using `scripts/backup-sqlite.py` before any deployment migration. Keep database files, APP_KEY and device credentials private. Test restore on a disposable copy, never by replacing the live store.

`ResidentSchema::upgrade` performs integrity checking, validates existing core columns, adds missing mobile columns and creates additive authentication/admin/delivery structures under one transaction. Incompatible schemas or duplicate constraints fail with rollback. It never replaces residents, transactions, receipts or balances. The Render initializer runs this upgrade/preflight for imported/existing stores as well as fresh ones; empty-store initialization still requires explicit authorization.

For an existing backed-up workstation database, `php apps/central-api/artisan resident:preflight` explicitly applies the additive upgrade. The command is not run against real records by tests. Unsupported legacy schemas need an operator-reviewed migration, not a reset. Preserve the original APP_KEY and existing device token; a mismatch must fail startup rather than silently rotate credentials.

Hardware maintenance remains local to the kiosk computer. Hosted administrator access supports account/device/ledger management, not direct remote sensor/actuator control. The UI states this boundary and does not call the loopback diagnostics route from a remote hostname.

Render still requires persistent storage, canonical HTTPS origin, Secure/HttpOnly cookies, explicit proxy trust, private device authentication and a successful container test before rollout. No external hosting change is implied by a local build or schema test.
