# Render deployment and local hardware

Use the existing Blueprint: repository `charlsse/eco-smartcycle`, branch `main`, path `render.yaml`. Click Retry, review the Starter service and persistent disk, and apply. Automatic deployment is off; later pushes need Manual Deploy.

Before the first successful start, set these PRIVATE environment values:

| Variable | Value |
|---|---|
| APP_KEY | Existing Central API key, from the prepared private `app-key.txt`; never generate a replacement |
| KIOSK_DEVICE_ID | Existing `CENTRAL_DEVICE_ID` in `apps/local-api/.env` |
| KIOSK_DEVICE_TOKEN | Contents of the existing file named by `CENTRAL_DEVICE_TOKEN_FILE`; not the gateway or Local API token |
| TEXTBEE_API_KEY | Existing real TextBee API key |
| TEXTBEE_DEVICE_ID | Existing TextBee Android gateway device ID |
| TEXTBEE_ALLOWED_RECIPIENTS | 1–5 approved test phones, comma-separated `+639XXXXXXXXX` numbers |

Under Render **Environment → Secret Files**, add `resident-backup.b64` using the contents of the prepared file. It is a consistent private SQLite snapshot including existing accounts, administrators, audit history, devices and balances. The entrypoint imports it only when `/var/data/resident.sqlite` does not exist, and never replaces an existing hosted database. It refuses a missing backup by default. Secret files are available at `/etc/secrets/filename` for Docker services: https://render.com/docs/docker-secrets . Do not commit backups, keys or tokens.

Generate a fresh consistent backup immediately before switching authority if local accounts changed:

```powershell
cd C:\xampp\htdocs\SmartCycle
node scripts/prepare-render-backup.mjs
```

The same directory also contains `render-private.env` with the six private environment values ready to enter in Render. Fill any blank TextBee values from the provider account. Never share this file publicly.

The command prints a new private `.tools/render-private-*` directory, without printing credentials. It reads the existing database without modifying it. Use `resident-backup.b64` and `app-key.txt` from the SAME directory. This snapshot transfer is one-time, not two-way database replication. After switching, use the hosted resident portal as the account authority.

Blueprint supplies these exact non-secret settings:

```dotenv
PORT=10000
APP_ENV=production
APP_DEBUG=false
SMARTCYCLE_CAPSTONE_HOSTING=true
RESIDENT_DEVELOPMENT_ENABLED=true
RESIDENT_HOSTED_ADMIN_ENABLED=true
RESIDENT_REMOTE_DEVICE_API=true
RESIDENT_DATABASE=/var/data/resident.sqlite
RESIDENT_ALLOW_LOOPBACK_LINKS=false
RESIDENT_SUPERVISED_SMS_ENABLED=false
RESIDENT_MOCK_CONFIRMATION=pending
RESIDENT_SMS_DRIVER=textbee
RESIDENT_SMS_REAL_ENABLED=true
RESIDENT_SMS_REQUIRE_REAL=true
TEXTBEE_HOURLY_BUDGET=20
TEXTBEE_DAILY_BUDGET=50
SESSION_DRIVER=file
SESSION_COOKIE=smartcycle_resident_hosted
SESSION_SECURE_COOKIE=true
SESSION_HTTP_ONLY=true
SESSION_SAME_SITE=lax
CACHE_STORE=file
LOG_CHANNEL=stderr
```

`APP_URL` and `RESIDENT_ORIGIN` derive automatically from `RENDER_EXTERNAL_URL`. Do not set localhost values. One service instance owns the disk, database, sessions and persistent application key. Do not scale replicas. The historical `RESIDENT_DEVELOPMENT_ENABLED` configuration name is retained for compatibility; hosted access additionally requires explicit capstone mode and debug off.

Optional: set `RESIDENT_POINTS_PER_BOTTLE` ONLY to a program-approved integer rate. Leave it absent when there is no approved rate: genuine deposits are recorded, points remain null, balances do not increase, and the UI explains the missing rate. Repeating a receipt cannot award twice. Adding a rate later does not silently retro-credit older deposits. Mock proposals are rejected in hosted production mode. Reward redemption remains unavailable.

After Live, verify `/login`, `/resident-api/session` (JSON), and `/admin`. Existing imported administrators retain their login. If there are no administrators, create one in Render Shell using `php apps/central-api/artisan admin:create` and enter a private strong password interactively. Administrator access, CSRF, same-origin checks and rate limits remain enforced. New residents still require operator approval. Keep the real TextBee Android gateway online with SMS permissions and SIM credit; no deployment check sends an SMS.

## Connect the laptop only after Render is Live

Finish any active bottle operation safely. From the project root:

```powershell
node scripts/connect-render.mjs https://YOUR-SERVICE.onrender.com
npm.cmd run dev:hardware
```

The connector validates HTTPS resident health and authenticated device readiness BEFORE changing configuration. It backs up both local env files, preserves tokens, identity, sensor pins, calibration and databases, and sets:

```dotenv
# apps/local-api/.env
CENTRAL_DRIVER=resident-https-mock
CENTRAL_API_URL=https://YOUR-SERVICE.onrender.com/device-api
CENTRAL_SYNC_ENABLED=true
# apps/kiosk/.env.local
VITE_RESIDENT_PORTAL_URL=https://YOUR-SERVICE.onrender.com
```

The existing transport driver name is retained for compatibility; real USB deposits use source `usb-serial`, Central receipts use source `central`. No mock sensor values are enabled. Before running the launcher again, stop its previous instance with Ctrl+C after resolving any operation. Close Arduino Serial Monitor/Plotter to release COM5. The launcher starts the bridge, Local API, kiosk, hardware polling and Central synchronization worker. Open `http://127.0.0.1:5173/official/`. Until you run the connector, the existing local website/hardware configuration continues to be used.

## One bottle

1. Keep servo power disconnected. Start with empty platform, IR clear, ultrasonic path clear.
2. Start recycling. Pass one empty PET bottle through the IR beam, then hold it still on the weighing platform until calibrated stable grams appear.
3. Scan the kiosk QR with the phone camera; log into the hosted resident account, confirm the matching code and link. QR becomes available after inspection. A pending/suspended resident cannot authorize passage.
4. After linking, move that bottle manually from the scale through the ultrasonic detection path into the collection bin. The sensor must observe clear → blocked → clear, while the platform returns to zero and IR clears. Leave the bottle in the bin.
5. Wait for Bottle Accepted and Central synchronization. With no approved rate, expect a recorded deposit and no awarded points. Finish the session or follow the next-bottle controls only after the opening and platform are clear. Do not force-reset a safety stop.

Docker is unavailable on the preparation laptop, so the first container build/health check must run on Render. Hosted SMS delivery, permanent-URL QR linking and an actual physical deposit must be checked after deployment. Automated tests use isolated temporary databases; they do not substitute for the physical test.
