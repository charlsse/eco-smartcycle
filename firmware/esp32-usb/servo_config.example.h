#pragma once
// Proposed independent PWM channels; mechanical roles/angles are deliberately unset.
#define SERVO_A_PIN 18
#define SERVO_B_PIN 19
#define PHYSICAL_ACTUATION_ENABLED false
static_assert(!PHYSICAL_ACTUATION_ENABLED, "Actuation requires a separately commissioned implementation; this firmware is sensor-only");
static_assert(SERVO_A_PIN != SERVO_B_PIN, "Servo GPIO collision");
static_assert(SERVO_A_PIN != IR_PIN && SERVO_A_PIN != HX_DATA_PIN && SERVO_A_PIN != HX_CLOCK_PIN && SERVO_A_PIN != ULTRASONIC_TRIGGER_PIN && SERVO_A_PIN != ULTRASONIC_ECHO_PIN && SERVO_A_PIN != BUZZER_PIN, "Servo A conflicts with a sensor");
static_assert(SERVO_B_PIN != IR_PIN && SERVO_B_PIN != HX_DATA_PIN && SERVO_B_PIN != HX_CLOCK_PIN && SERVO_B_PIN != ULTRASONIC_TRIGGER_PIN && SERVO_B_PIN != ULTRASONIC_ECHO_PIN && SERVO_B_PIN != BUZZER_PIN, "Servo B conflicts with a sensor");
