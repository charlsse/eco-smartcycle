# SmartCycle administration

Start the existing system with `node scripts/dev-local.mjs`, then open **http://127.0.0.1:8002/admin**. The console runs directly on the central API; no separate frontend installation or build is needed.

Create an administrator from the repository root:

```powershell
Set-Location apps/central-api
../../.tools/php/php.exe artisan admin:create
```

Enter your email and a password of at least 12 characters at the prompts. Alternatively, `admin:create admin@example.com --generate` prints a randomly generated password once. Credentials are hashed in a new administrators table inside the existing resident database. Existing accounts and transaction data are preserved.

The console provides system totals, recent daily recycling activity, searchable and paginated residents, resident approval and suspension, registered device enable/disable controls, transactions, a CSV export, and the audit log. Access changes require a reason and are committed atomically with their audit entry. Approval requires an already verified mobile number. Suspending residents or disabling devices cancels their central QR sessions; this does not send physical commands to a machine. Device enrollment remains the existing operator provisioning workflow; device secrets are never displayed here.

Administration has a separate session role from resident access, two-hour maximum login lifetime, login throttling, CSRF protection, same-origin writes, and loopback-only host/client checks. It is unavailable through the public resident tunnel. It inherits the existing development-only central authority gate. There are no default administrator credentials.

Transactions remain immutable. The admin console cannot award real points, override receipts, redeem rewards, send SMS, or operate hardware. These services retain their existing system limitations. CSV exports include all transactions, regardless of the on-screen search, and are recorded in the audit log. Dates in the overview chart and CSV are UTC; table dates use the browser's local timezone.

Verification:

```powershell
.tools/php/php.exe apps/local-api/vendor/phpunit/phpunit/phpunit --configuration apps/central-api/phpunit.xml
node --check apps/central-api/admin/admin.js
```
