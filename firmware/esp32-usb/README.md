# ESP32 USB sensor firmware

## Tested sketch integration (laptop)

The user-supplied standalone sketch prints human-readable text and cannot be
flashed unchanged for the web kiosk. This sketch preserves the USB JSON protocol.
The tested signed factor (-417 counts/g) is applied on the host after an explicit
empty-scale capture; no automatic startup tare hides an object on the scale.

1. Upload this folder's `esp32-usb.ino`, then close Serial Monitor/Plotter.
2. Run `npm.cmd run hardware:setup -- COM5` from the repository root. Keep the
   scale empty, IR clear and ultrasonic path clear, then type `EMPTY` when asked.
   This writes a fresh calibration and configures Node and Laravel consistently.
3. Stop older SmartCycle API/Vite/bridge processes before running
   `npm.cmd run dev:hardware`. The launcher uses Local API port 8001 by default,
   leaving unrelated port 8000 services alone. The kiosk is at
   `http://127.0.0.1:5173/official/`.
4. Confirm live IR, grams and cm in diagnostics. Verify grams against an
   independent known mass: the supplied source describes -417 as an estimate.
5. Start an inspection and link a resident with the kiosk QR. Block IR, move the
   bottle to the weighing platform and hold it still for about 2 seconds, then
   test the drop-path obstruction and clearing. IR may clear during weighing.

Buzzer commands give one, two and three nonblocking 160 ms beeps for detection,
stable measurement and observed passage. Without an operation binding, local IR
and weight-change feedback still work. Host weight stability and clear/blocked/
clear passage checks remain in place; the standalone sketch's single echo and
automatic reset are not treated as confirmed deposits or mechanical reset.
Passage observation requires an active resident link. Servo and rewards remain
disabled because the supplied sketch has no actuator/position/material evidence.

The setup command uses a 5 g minimum, 1 g stability spread and a measured
ultrasonic background with obstruction 12 cm nearer and clear hysteresis 4 cm
nearer. These are test settings; confirm them on the installed apparatus.

See [complete setup, protocol and physical test procedure](../../docs/hardware/usb-serial-integration.md).

Compile-verified on ESP32 Dev Module / Arduino-ESP32 3.3.12 with ArduinoJson 7.3.2. Not flashed or physically verified. Copy `board_config.example.h` to `board_config.h`, inspect the supplied pin map and voltage levels, and set WIRING_REVIEWED only after the actual wiring review.

GPIO26 and the MG996R servo are never configured or driven. Use sensor-only bench tests with actuator power disconnected. This sketch provides observations and bounded buzzer feedback, never PET identity, gate-position assertions, transactions or points.
