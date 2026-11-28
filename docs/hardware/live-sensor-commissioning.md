# Live sensor commissioning

Current policy: USB passages are observations only, with no confirmed deposits or points. See [deposit verification](../architecture/deposit-verification.md) and [selected components and disabled two-servo foundation](selected-components-and-servos.md). Manual mode supports clearance-checked continuation, not acceptance.

The JSON protocol remains `smartcycle-usb-1`, 115200 baud, board ID
`smartcycle-esp32-001`. Sensor GPIO activation is still blocked by
`WIRING_REVIEWED=false` in `firmware/esp32-usb/board_config.h`.
GPIO26 is never driven. Buzzer audio defaults off. Neither diagnostics nor
USB observation events create deposits, transactions or Eco-Points.

## Physical activation gate

Previous wiring notes are not physical verification. Before changing the flag,
the operator must confirm all of these on the actual installation:

- IR OUT to GPIO25 has compatible 3.3 V logic in both beam states. Determine
  whether the receiver requires a pull-up; do not pull a 5 V output into the ESP32.
- HX711 DT32/SCK33, module type, supply and digital logic compatibility are
  verified. Identify analog and digital supplies separately when available.
- HC-SR04 TRIG27/ECHO35 has a functioning divider/level shifter. For the planned
  divider: ECHO -> 1 kohm -> GPIO35 junction -> 2 kohm -> ground. Check the
  installed values and voltage; GPIO35 is input-only.
- Sensor grounds and ESP32 ground are shared; inspect with power removed.
- The 5 kg load cell is correctly mounted, unloaded for tare, and protected from
  overload. Confirm E+/E-/A+/A- using the actual cell documentation.
- Servo signal and power remain disconnected.

Only after these confirmations, set `WIRING_REVIEWED true`, keep
`AUDIO_ENABLED false`, upload `esp32-usb.ino` to ESP32 Dev Module / COM5 using
Arduino-ESP32 3.x and ArduinoJson 7.x. Close Serial Monitor/Plotter after upload.
Do not change the protocol or add debug text to the JSON serial stream.

## Individual tests and fresh sample capture

Run from the project root. Only one program can own COM5. Stop the persistent
bridge before using this bench reader; close the bench reader before restarting
the bridge. The reader uses the existing strict JSON decoder and gateway hello
handshake, opens only CP210x serial 0001 / 10C4 / EA60, and sends no operation or
actuation commands. Output files must be new; captures are never overwritten.

```powershell
node apps/serial-bridge/src/bench.mjs COM5 15 .tools/ir-clear.json
node apps/serial-bridge/src/bench.mjs COM5 15 .tools/ir-blocked.json
node apps/serial-bridge/src/bench.mjs COM5 15 .tools/hx-empty.json
node apps/serial-bridge/src/bench.mjs COM5 15 .tools/hx-reference-1.json
node apps/serial-bridge/src/bench.mjs COM5 15 .tools/hx-reference-2.json
node apps/serial-bridge/src/bench.mjs COM5 15 .tools/hx-holdout.json
node apps/serial-bridge/src/bench.mjs COM5 15 .tools/ultrasonic.json
```

IR: test clear -> blocked -> clear at least five times. Expect false -> true ->
false after the 100 ms debounce. If inverted, confirm wiring/voltage then change
`IR_ACTIVE_LEVEL` to HIGH and upload. A digital input cannot distinguish a
disconnected receiver from some valid steady logic states: physical checks are
required; do not call a constant value verified detection.

HX711: warm up the mounted cell, record unloaded, then two different accurately
known masses and an independent holdout. Each capture includes a `raw` array of
fresh ADC conversions, sequence/uptime and range statistics. Check repeatability
after unloading/reloading. Signed slopes are supported. Never replace missing
or saturated samples with zero. A stuck-low DT can yield constant raw counts;
only a repeatable response to known loads verifies the cell.

Build the existing fitter's input using each capture's `raw` array:
`emptyRaw`, `references: [{grams,raw}, {grams,raw}]`,
`holdouts: [{grams,raw}]`, and `policy` containing physically chosen
`maxSpreadGrams`, `minGrams`, `maxGrams`, `passageBlockedCm`, `passageClearCm`.
The current inspection policy supports up to 1000 g even with a 5 kg cell.

```powershell
node apps/serial-bridge/src/calibrate.mjs .tools/calibration-samples.json .tools/reviewed-calibration.json
```

The fitter zeros using the unloaded mean and computes counts/gram from known
masses. It emits `reviewed:false`: review holdout accuracy, drift, mounting,
mass limits and thresholds before setting that to true. This is host-side tare;
there is no automatic tare or calibration-changing command on the ESP32.

Ultrasonic: use a flat target at measured distances (for example 10, 20 and 30 cm),
then test clear -> blocked -> clear in the mounted path. Missing echoes, distances
outside 2..400 cm, or the 25 ms echo timeout produce null, never zero. Choose
blocked and clear thresholds from actual measurements. One HC-SR04 detects path
occupation/passage, not direction: it cannot independently prove downward travel,
PET identity or deposit. Use a controlled jig; do not drop into an unverified
mechanism. The current two-blocked/two-clear 120 ms sampling may miss rapid passes;
measure repeatability at expected speed before approving the installation.

## Existing kiosk activation

Use the existing configuration procedure in `usb-serial-integration.md`, phases
1 through 3, preserving credentials and existing databases. Raw diagnostics can
be shown without a calibration file; calibrated inspection and QR pairing require
a reviewed calibration. Do not run the Python gateway alongside the USB bridge.

The operational kiosk is `/official/`. Selecting
`VITE_HARDWARE_ADAPTER=usb-serial` also prevents the root entry from selecting the
guided demo. `HardwareStatus` polls authenticated `/readiness` once per second,
shows live IR/raw/distance and connection state, and hides readings on disconnect.
Keep `KIOSK_SIMULATION_ENABLED=false`. First run the bridge in diagnostics-only
mode (`SMARTCYCLE_SERIAL_SENSOR_EVENTS=false`), then enable observation events only
after individual sensor checks. Raw status never requires a resident identity.

After reviewed calibration, start a sensor-only inspection: IR drives DETECTED,
stable calibrated mass drives INSPECTING. At INSPECTING the existing phone QR
pairing is available; backend still enforces device/session ownership and Central
admission. A linked clear/blocked/clear passage is an observation only. Gate state
remains unknown, count remains zero and no reward transaction is created.

USB loss, stale frames, sequence errors or malformed frames stop active processing;
reconnection does not resume it automatically. Null sensor data is unavailable,
not proof of a particular wiring fault. Never use simulated test fixtures as
physical commissioning evidence.
