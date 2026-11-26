# Render capstone hosting

This Blueprint hosts the existing resident portal and PHP API together. It does
not move COM5, the kiosk, Local API, sensor calibration or the USB bridge online.
It retains the existing explicit capstone/local authority boundary; it does not
certify the prototype as a production rewards service.

## Create the Blueprint

In Render, select `charlsse/eco-smartcycle`, branch `main`, Blueprint path
`render.yaml`, then Retry. Review the paid Starter service and 1 GB disk cost
before applying. Automatic deploys are off to prevent Git pushes from restarting
an active demonstration.

Enter these values only in Render's private environment fields:

- `TEXTBEE_API_KEY` and `TEXTBEE_DEVICE_ID`: use your existing private provider settings.
- `TEXTBEE_ALLOWED_RECIPIENTS`: approved phone numbers in E.164 format, comma-separated.
- `KIOSK_DEVICE_ID`: the existing `CENTRAL_DEVICE_ID` from `apps/local-api/.env`.
- `KIOSK_DEVICE_TOKEN`: the contents of the file named by
  `CENTRAL_DEVICE_TOKEN_FILE` in that same local environment. This is not the USB
  gateway token and not the browser's Local API device token.

No OTP is sent by deployment or health checks. TextBee recipient restrictions and
rate limits still apply. Budget defaults are 20/hour and 50/day; review these
before deployment. The container derives the HTTPS portal origin from Render's
assigned URL, generates one persistent APP_KEY, and initializes only a missing
database. New hosting starts with no resident accounts. Existing laptop accounts
are preserved locally and are not automatically uploaded; arrange a private,
consistent database and key transfer if those accounts must move.

## After Render reports Live

1. Open `https://YOUR-SERVICE.onrender.com/login`.
2. Verify `https://YOUR-SERVICE.onrender.com/resident-api/session` returns JSON.
3. Back up `apps/local-api/.env`, then change only:

   ```dotenv
   CENTRAL_DRIVER=resident-https-mock
   CENTRAL_API_URL=https://YOUR-SERVICE.onrender.com/device-api
   ```

   Keep the existing device ID and private token file. The existing hosted
   authority protocol still labels itself mock-central; no real reward rate is
   enabled by this deployment.

4. Set `VITE_RESIDENT_PORTAL_URL=https://YOUR-SERVICE.onrender.com` in
   `apps/kiosk/.env.local`.
5. Resolve any active bottle inspection before restarting the Local API/Vite.
   Keep the calibrated USB bridge running. Refresh the kiosk and request a new QR.
6. Use the deployed portal for phone login. A localhost portal is a separate
   authority; do not mix it with the hosted database.

Do not change the working laptop's URLs until the Render health checks pass.
The persistent disk stores `/var/data/resident.sqlite`, sessions, caches and the
application key. Keep private backups; never commit any of these to Git.

## Validation limits

The Docker image must build on Render before the deployment is considered ready.
PHP syntax and source/schema checks can run without Docker, but do not substitute
for the container's first build, HTTPS login, OTP delivery and QR-link test.
