# Hardware gateway boundaries

Phase 6 provides an authenticated loopback Python gateway, a durable mock transport journal, and a Laravel bridge. See the [proposed ESP32 protocol](esp32-protocol.md), [firmware responsibilities and physical verification checklist](firmware-verification.md), and [setup and recovery instructions](../deployment/phase-6.md).

The transport interface exposes open, poll, write and close. Mock heartbeats report communication health only; explicit developer inputs drive bottle events and command acknowledgments. The Python transport still keeps real serial access locked; the opt-in Node bridge below owns USB sensor communication. No firmware, wiring, sensor capabilities, gate angles or physical deposit confirmation have been verified.

The machine has one shared opening. Rejected bottles must be removed through that same opening. A command acknowledgment never proves gate movement or a deposited bottle. No confirmed rewards originate in the gateway.

USB Serial integration is now available through the opt-in Node bridge. See [USB setup, verification and current limits](usb-serial-integration.md). The Python mock gateway remains available and unchanged.
