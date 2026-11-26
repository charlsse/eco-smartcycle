# Phase 6 firmware and physical verification requirements

Update: [sensor-diagnostic firmware source and receive-only capture tooling](../../firmware/esp32-commissioning/README.md) have been prepared. They are uncompiled/unflashed here and do not implement motor commands or physical transaction confirmation. The historical gaps below remain physical release requirements. [Current evidence and activation plan](../prototype-integration.md).

No firmware, pins, wiring, servo angles, calibrated measurements, bin sensor model or real-device transport has been implemented or verified. The HX711/load-cell role is planned; its electrical and measurement configuration remains unconfirmed.

## Planned firmware responsibilities

- Read the verified bottle-detection sensor and debounce/filter its signal.
- Read HX711/load-cell data with verified excitation, wiring, gain, calibration, tare and stable-measurement rules. Report explicit grams and measurement failures.
- Monitor the actual bin-capacity sensor and inhibit acceptance when its signal is full, faulty or unavailable according to verified safety policy.
- Operate the acceptance servo only through a firmware safety state machine, with verified mechanical limits, occupancy/position interlocks and watchdog behavior.
- Enforce one active operation, allowed command types, protocol compatibility, command-ID deduplication and correlated ACKs. Report ACK separately from physical outcomes.
- Emit device errors and only confirmation states that installed sensors can establish. Firmware contains no resident account, Eco-Points or reward business logic.

## Safe default and confirmation gaps

The intended safe default is **acceptance inhibited**, with a mechanically safe closed/non-accepting gate where the verified mechanism permits it. Do not assume a PWM value, servo angle or loss of power produces that position. The gateway starts with gate position unknown, inhibits processing after faults, and never moves a real gate. Closing under an occupied opening might itself be unsafe; an actual fail-safe must be established by the mechanical/electrical review.

| Required fact | Current gap / verification required |
| --- | --- |
| Bottle detected at shared opening | Sensor model, location, polarity, debounce and false-detection behavior unverified |
| Weight valid and stable | Load-cell capacity, mounting, HX711 wiring/gain, calibration, tare, drift and overload behavior unverified |
| PET eligibility | Weight alone is insufficient; material/type validation method and approved eligibility policy unconfirmed |
| Gate open/closed | Servo command/ACK is insufficient; position feedback or verified limit sensors have not been identified |
| Physical deposit reached collection bin | Deposit-confirmation sensor and placement unconfirmed; counting cannot rely on elapsed time |
| Rejected bottle removed/opening clear | Removal/occupancy sensor coverage and failure modes unconfirmed |
| Bin available/full | Capacity sensing technology, placement and threshold unconfirmed |
| Mechanism idle/safe reset | Feedback/interlocks needed to prove a safe reset are unconfirmed |

Mock reset assertions are deliberate test inputs, not evidence from the actual machine. Returning to idle in gateway mode requires explicit safe reset even if Laravel last saw WAITING: an insertion could be queued in the gateway but not yet consumed.

## Recovery behavior

The mock heartbeat deadline defaults to 5 seconds and operation/ACK progress deadline to 30 seconds. These are configurable software-test values, NOT approved physical timings. Heartbeats do not extend operation deadlines. Communication loss inhibits processing, marks position unknown and unresolved commands unknown. Transport reconnect backs off from 1 to at most 8 seconds; heartbeat restoration restores connection only, never clears ERROR or replays a command.

Laravel's watcher and React use committed state. If the watcher disappears, a previously connected operation fails closed when a snapshot observes more than 8 seconds since the last successful bridge status. In-progress operation deadlines are also persisted in Laravel. These polling checks are not a substitute for a firmware watchdog or emergency stop.

After a fault, inspect the simulated state, restore communication, request a NEW explicit reset proposal from Laravel, inject its correlated ACK, then assert safe reset only after the simulated opening/gate/mechanism/bin conditions are satisfied. Rejection normally requires bottle_removed first. Rebooting the gateway retains its active operation and journals and requires recovery. A changed/deleted gateway database or cursor gap requires operator reconciliation; automatic journal reset is intentionally absent.

## Checklist before any real hardware activation

- Record exact mini-PC/ESP32 boards, power supplies, USB adapters and electrical voltage/current limits.
- Review and approve wiring diagram, grounding, isolation, emergency-stop behavior and power-loss protection.
- Verify sensor models, placement, polarity, calibration, noise handling and all confirmation gaps above.
- Verify servo supply, mechanical range, safe rest position, obstruction response and interlocks without relying on guessed angles.
- Confirm transport choice, device identity/port assignment, baud/framing, reconnect/reboot behavior and firmware protocol version.
- Define boot/session handshake, clock/uptime mapping, command authentication, deduplication persistence and watchdog timeouts.
- Test receive-only transport first using approved firmware; opening a serial port can change control lines, so it is not assumed harmless.
- Obtain explicit testing approval for a staged hardware test plan with observers, physical safeguards and stop criteria.
- Only then implement/review the locked serial adapter and separately versioned firmware. Keep real motor tests separate from application tests.
- Test unplug/replug, dropped/duplicate/out-of-order messages, reset during occupancy, sensor failure, full bin and power interruption before enabling deposit/reward proposals.

Official pySerial documentation notes that opening ports may change RTS/DTR; this is one reason this phase does not even open a candidate port: [pySerial API](https://pyserial.readthedocs.io/en/latest/pyserial_api.html).
