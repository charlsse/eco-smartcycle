# Selected hardware and disabled two-servo foundation

The selected parts are an ESP32 WROOM-32 38-pin Type-C CP2102 development board and 38-pin expansion shield, GOGOU 5mm–30cm IR break-beam pair, HX711 and load cell, HC-SR04, two MG996R 180-degree metal-gear servos, echo-divider resistors, jumper wires and a USB Type-C data cable. A 12 V 5 A enclosed adapter and high-current DC-DC buck converter are proposed power components, not verified installation specifications.

| Function | GPIO | Status |
| --- | --- | --- |
| IR signal | 25 | Preserved; receiver pinout/polarity/voltage require inspection |
| HX711 DT / SCK | 32 / 33 | Preserved |
| HC-SR04 TRIG / ECHO | 27 / 35 | Preserved; ECHO input requires the verified voltage interface |
| Proposed servo A / B PWM | 18 / 19 | No collision with current sensor/buzzer assignments; no physical output enabled |

Check the actual board/shield routing and other peripherals before adopting the proposed PWM pins. GPIO18/19 have multiplexed functions; future SPI or other peripherals could conflict. Consult the [Espressif ESP32 datasheet](https://www.espressif.com/sites/default/files/documentation/esp32_datasheet_en.pdf) for the exact board design review. The software conflict checks cannot inspect wiring.

`apps/serial-bridge/src/servos.mjs` supplies a pure mock with two independent channels, startup inhibition, command deduplication, bounded positions/timeouts, independent mock feedback, fault inhibition and explicit reviewed recovery. ACK never proves movement; movement feedback never proves collection. It has no serial/PWM writer and is not connected to a physical movement endpoint. `servos.example.json` deliberately leaves roles, safe ranges, initial/recovery positions and timing unset. Synthetic test angles are test data only.

The sensor firmware includes compile-time GPIO conflict checks and a disabled physical-actuation gate in `servo_config.example.h`. It does not attach a PWM servo channel or energize either actuator. Changing a flag alone cannot enable movement: a commissioned implementation is still required. Existing sensor firmware and GPIO26 non-actuation are preserved.

Before physical work, establish both motors' mechanical roles, travel/clearance, safe initial/recovery positions, independent position/collection sensing, power-loss behavior and emergency stop. Verify each specific module's documentation, receiver connections, converter ratings/regulation, grounding and supply behavior under measured transient loads. Do not connect the proposed 12 V supply directly to a servo or assume a generic MG996R listing establishes the purchased units' electrical ratings. Use qualified electrical/mechanical review for the installation.

Run `npm run test:serial` for synthetic servo, framing and calibration tests. This never opens a serial port. Compile sensor firmware with the installed Arduino CLI, `esp32:esp32:esp32` core and ArduinoJson library; compilation is not physical commissioning. Do not upload or activate outputs without a separate witnessed physical acceptance procedure.
