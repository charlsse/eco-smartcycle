# Windows USB Serial bridge

Uses the existing root `serialport` dependency and Node 24's built-in SQLite. Start in diagnostics mode; do not run alongside the Python gateway against the same port/device.

See [setup, calibration, protocol, startup commands, tests and current limitations](../../docs/hardware/usb-serial-integration.md).

- `npm.cmd run serial:list`: read-only port inventory.
- `npm.cmd run serial:bridge`: start with current process environment.
- `npm.cmd run serial:bench -- COM5 15 .tools/new-capture.json`: physical diagnostics and fresh RAW capture; close other COM5 owners first. Sends only the JSON hello handshake.
- `node --env-file=apps/serial-bridge/.env apps/serial-bridge/src/main.mjs`: start from a reviewed private configuration copied from `.env.example`.
- `npm.cmd run test:serial`: synthetic unit tests only.
- `npm.cmd run test:serial:integration`: isolated synthetic board, real Laravel and kiosk browser test.

No production injection endpoint, servo control, transaction creation or points awarding exists in this bridge.

For the physical wiring gate, individual sensor tests, tare/calibration captures and kiosk activation, see [live sensor commissioning](../../docs/hardware/live-sensor-commissioning.md).
