# Repository maintenance and backup hygiene

## Preserve the working installation

Start the prepared workspace with `node scripts/dev-local.mjs`. It checks and reuses the resident portal (5174), resident API (8002), kiosk (5173) and local API (8000). An occupied but unhealthy port is an error to investigate, not permission to terminate an unknown process.

Keep `node_modules`, Composer `vendor`, the gateway `.venv`, portable PHP, lockfiles and environment examples. A large directory is not proof that it is disposable. Keep mock adapters and the reference state-machine implementation: tests and controlled demonstrations use them.

Do not clear runtime session storage, active logs, SQLite journals, synchronization queues or unresolved operation records as part of cache cleanup. Database backups must use SQLite's backup API, such as `scripts/backup-sqlite.py`, rather than copying only a live main database file. A coherent multi-service recovery point additionally requires pausing writers; individual integrity-checked snapshots do not establish cross-service transaction consistency.

## Private recovery backups

Recovery backups contain secrets and resident data. Store them outside the served project under a private account directory, with access limited to the operator. Never attach them to a public source release. Keep a file hash manifest, archive verification result and mapping from consistent SQLite snapshots to their original paths.

An audit backup may omit installed `node_modules`, `vendor` and `.venv` directories when those installations are preserved and their manifests/lockfiles are included. Restore source and configuration selectively with services stopped; restore SQLite snapshots instead of mixing an old main database with unrelated live WAL files. Preserve APP_KEY and credentials. Never use installation, reseeding or key-generation commands to restore an existing system.

## Public source releases

Do not use Explorer's **Compress to ZIP** on the working project. `.gitignore` does not filter a raw filesystem archive. No Git repository currently exists here, so ignored files are still present on disk.

Prepare a separate staging directory containing only reviewed application source, contracts, firmware source, deployment examples, scripts, documentation and dependency manifests/lockfiles. Include only example environment files. Exclude all actual `.env` files, private token/key files, databases and journals, runtime storage, logs, `.tools`, dependency installations, test-run directories and private backup archives. Review screenshots and other evidence for personal data before including them.

Before publishing, inspect the archive file list and contents for credentials, OTP material and resident records. If Git is introduced, review `git status --ignored` and the staged diff before the first commit; `.gitignore` does not protect files that were already tracked or explicitly force-added. Never put a private recovery backup into Git.

## Regenerable artifacts

Source-side Python bytecode, pytest caches and PHPUnit result caches can be removed when their tests are not running. Keep active Vite caches while the development servers use them. Keep build outputs needed by preview/deployment, and preserve historical reports and screenshots even when some images have identical hashes.

After a justified cleanup, rebuild both frontends and run the kiosk, resident API, local API and Python tests, followed by the isolated browser suites. Browser integration uses private fixture databases; do not substitute operational databases. Some browser suites overwrite documentation screenshots, so retain the prior evidence in a verified backup and restore historical captures when no UI change is intended.
