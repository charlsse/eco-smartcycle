#pragma once
// Set true only after checking the actual board, shared ground and sensor voltage levels.
#define WIRING_REVIEWED false
#define BOARD_ID "smartcycle-esp32-001"
#define IR_PIN 25
#define IR_ACTIVE_LEVEL LOW // Verify polarity on the actual sensor.
#define HX_DATA_PIN 32
#define HX_CLOCK_PIN 33
#define ULTRASONIC_TRIGGER_PIN 27
#define ULTRASONIC_ECHO_PIN 35 // INPUT ONLY; use the already specified voltage divider.
#define BUZZER_PIN 14
#define AUDIO_ENABLED false // Sensor commissioning: keep buzzer silent.
// GPIO26 is intentionally never configured, attached, written or pulsed in this firmware.
