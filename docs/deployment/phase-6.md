# Phase 6 local gateway setup and recovery

Phase 6 is opt-in, mock-only. Existing Phase 5 direct simulation remains available with `GATEWAY_ENABLED=false` and `VITE_HARDWARE_ADAPTER=mock`. Never switch event ownership in the middle of an unresolved operation. Complete/recover the current mock session first; do not delete its database to change modes.

## Automated verification

From the repository root (PowerShell):

```powershell
apps/hardware-gateway/.venv/Scripts/python.exe -m pytest apps/hardware-gateway/tests -q
npm.cmd run test:gateway:integration
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run test:browser:isolated
npm.cmd run test:production
```

The gateway integration runner creates separate private Laravel and gateway SQLite databases, device/gateway credentials, and servers on ports 8001, 5175 and 8766. It launches the Laravel watcher and a Chrome test of the full path. It tests proposed command ACKs separately from gate/deposit confirmations, rejection/removal/reset, heartbeat loss/reconnect, and safe session end. No real port is opened. Set `SMARTCYCLE_PHP` and `SMARTCYCLE_PYTHON` to compatible executables if the prepared Windows paths do not exist. Run gateway and ordinary browser suites sequentially because they share isolated HTTP ports. Test databases are retained under ignored `.tools/browser-*`; the runner stops its services.

Backend checks, from `apps/local-api`:

```powershell
../../.tools/php/php.exe artisan migrate
../../.tools/php/php.exe artisan test
../../.tools/php/php.exe vendor/bin/pint --test
```

Python dependencies remain standard-library only at runtime. Use the existing editable install (`pip install -e '.[dev]'`) and pinned development requirements from the foundation setup. PySerial is only a proposed candidate; it is not needed, installed, imported or activated here.

## Prepare a development gateway

Preserve the existing device credential from Phase 5. Create a **separate** private gateway token once, using exclusive file creation so an existing credential is not overwritten:

```powershell
apps/hardware-gateway/.venv/Scripts/python.exe -c "from pathlib import Path; import secrets; p=Path('.tools/gateway-token'); p.parent.mkdir(exist_ok=True); p.open('x').write(secrets.token_hex(32))"
```

Restrict the file to trusted local operators. Do not paste the token into React configuration or a URL. In `apps/local-api/.env`, set:

```dotenv
GATEWAY_ENABLED=true
GATEWAY_URL=http://127.0.0.1:8765
GATEWAY_TOKEN_FILE=C:/xampp/htdocs/SmartCycle/.tools/gateway-token
```

Use your actual absolute path if this checkout is elsewhere. Keep `APP_ENV=local` and the mock identification setting `KIOSK_SIMULATION_ENABLED=true`. In `apps/kiosk/.env.local`, set `VITE_HARDWARE_ADAPTER=gateway-mock` alongside the Phase 5 server-only device-token path. Restart Laravel/Vite after configuration changes (clear Laravel config cache if you enabled caching). The kiosk then hides its direct hardware simulation panel; direct event/recovery/reconnect routes also return 403 in Laravel.

In a gateway terminal at the root, export these process variables; Python does not automatically load `.env` files:

```powershell
$env:SMARTCYCLE_GATEWAY_TOKEN_FILE=(Resolve-Path .tools/gateway-token).Path
$env:SMARTCYCLE_GATEWAY_STATE_FILE=Join-Path $pwd '.tools/gateway.sqlite'
$env:SMARTCYCLE_GATEWAY_TRANSPORT='mock'
$env:SMARTCYCLE_MOCK_INJECTION='true'
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway --serve
```

The API binds only 127.0.0.1:8765. `SMARTCYCLE_GATEWAY_PORT` changes this loopback port; update Laravel's URL to match. `.env.example` lists validated timing/logging fields and candidate device port/baud settings. Blank device port is intentional; setting transport=serial is rejected regardless of port or baud.

Start Laravel and Vite normally, then start the watcher in another terminal from `apps/local-api`:

```powershell
../../.tools/php/php.exe artisan smartcycle:gateway-poll kiosk-development --watch
```

The argument is the device UUID or its unique provisioned name; use the name from your setup. `--watch` polls once per second; omit it for a single step. This watcher is a development process, not an installed OS service. Keep it running during mock sessions. A missing watcher causes the API to report disconnected/error rather than continue claiming healthy operation.

## Manual mock flow

Open the kiosk, identify `DEMO-001` and Continue. The watcher binds the active operation; React displays committed state using authenticated polling. In a developer terminal, export the same gateway token-file variable (and port if changed), then use:

```powershell
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway.mock_cli status
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway.mock_cli inject bottle_detected
'{"weightGrams":23.5}' | Set-Content .tools/mock-payload.json -Encoding UTF8
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway.mock_cli inject measurement_received --payload-file .tools/mock-payload.json
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway.mock_cli inject validation_accepted
```

Allow the watcher/UI to show each committed stage. From `apps/local-api`, issue the explicit mock acceptance proposal:

```powershell
../../.tools/php/php.exe artisan smartcycle:gateway-command kiosk-development request_accept
```

It prints a `commandId`; `status=sent` means no physical action is confirmed. In the mock CLI terminal, substitute that ID:

```powershell
'{"commandId":"REPLACE_WITH_ID","commandType":"request_accept"}' | Set-Content .tools/mock-payload.json -Encoding UTF8
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway.mock_cli inject command_ack --payload-file .tools/mock-payload.json
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway.mock_cli inject gate_open_confirmed
apps/hardware-gateway/.venv/Scripts/python.exe -m smartcycle_gateway.mock_cli inject deposit_confirmed
```

Only the last validated event proposes demonstration points through the existing Phase 5 rules. Confirmed rewards still require the explicit mock central service; the gateway never calculates points.

For rejection, inject `validation_rejected` with `{"reason":"ineligible"}` after detection/measurement, then `bottle_removed`. The bottle is retrieved through the same opening. Another insertion is blocked until reset.

For recovery, run `smartcycle:gateway-command kiosk-development request_reset`. Its output includes a NEW commandId and recoveryId. Explicitly inject `command_ack` with commandType=request_reset, then `reset_complete` with that commandId/recoveryId and four literal true flags: openingClear, gateClosed, mechanismIdle and binAvailable. Only assert these simulated conditions deliberately. The watcher processes ACK before reset in journal order. It then binds the next operation, or completes a pending session end. No automatic physical confirmation is generated.

For larger payloads or exact duplicate-message tests, `mock_cli inject-file PATH` accepts a complete envelope JSON file without regenerating its ID/timestamp. `mock_cli status` shows current operation/sequence and command outcomes. Invalid or stale requests fail without automatic retry.

Use `mock_cli heartbeat-off` to simulate missing device heartbeats. After the configured deadline, processing stops. `heartbeat-on` permits reconnection but leaves ERROR latched; explicit reset remains required. `disconnect` exercises immediate mock transport loss. Do not resend an acceptance command with an unknown outcome. After journal replacement/gaps, stop and reconcile the retained records; there is no automatic destructive reset or command replay.

## Delivery choice

Laravel 13 supports SSE, verified in the [official response documentation](https://laravel.com/framework/docs/13.x/responses). This project currently uses a single-process PHP development server and low-frequency machine-state snapshots. Long-lived streams could occupy that server, and no WebSocket infrastructure is installed. Phase 6 therefore uses the explicitly permitted polling fallback: authenticated same-origin requests, one outstanding request, snapshot deduplication, per-operation sequence ordering, retired-operation rejection and 1/2/4/8-second reconnect backoff. The browser updates animations only after Laravel commits the state. Failed reads pause processing controls; they never fabricate success.

The transport-facing PHP client uses bounded timeouts, no redirects, and no automatic command retries; see [Laravel HTTP client](https://laravel.com/framework/docs/13.x/http-client). An SSE/WebSocket delivery implementation may later replace the `LocalEventDelivery` interface after deployment support is verified, without changing event authority or safety rules.

See [proposed protocol](../hardware/esp32-protocol.md), [firmware/sensor checklist](../hardware/firmware-verification.md), and [Phase 6 results](../phase-6-report.md).

The production smoke runner owns a separate preview on port 5176 and stops it after verification; it does not reuse an existing development preview.
