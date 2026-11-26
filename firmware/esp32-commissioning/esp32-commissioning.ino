// Diagnostic firmware only. No servo/buzzer attachment, PWM, or business confirmations.
// Unknown/unconfigured sensors emit null, never fabricated zero measurements.
#include <Arduino.h>
#include <esp_system.h>
#include <math.h>
#if __has_include("board_config.h")
#include "board_config.h"
#else
#include "board_config.example.h"
#endif

char bootId[33];
uint32_t sequenceNumber = 0, lastSample = 0, irChanged = 0;
int irCandidate = -1, irStable = -1;

bool hxSample(int32_t &value) {
  if (!WIRING_REVIEWED || HX_DATA_PIN < 0 || HX_CLOCK_PIN < 0 || digitalRead(HX_DATA_PIN) != LOW) return false;
  uint32_t raw = 0;
  // Keep each clock high interval short; no blocking serial output inside this section.
  noInterrupts();
  for (int i=0; i<24; ++i) {
    digitalWrite(HX_CLOCK_PIN, HIGH); delayMicroseconds(1);
    raw = (raw << 1) | digitalRead(HX_DATA_PIN);
    digitalWrite(HX_CLOCK_PIN, LOW); delayMicroseconds(1);
  }
  digitalWrite(HX_CLOCK_PIN, HIGH); delayMicroseconds(1);
  digitalWrite(HX_CLOCK_PIN, LOW); // 25 pulses: channel A, gain 128; verify module configuration.
  interrupts();
  value = (raw & 0x800000) ? (int32_t)(raw | 0xff000000) : (int32_t)raw;
  return raw != 0x7fffff && raw != 0x800000; // Saturation is unknown, not usable weight.
}

void setup() {
  Serial.begin(115200);
  for (int i=0; i<4; ++i) snprintf(bootId+i*8, 9, "%08lx", (unsigned long)esp_random());
  if (WIRING_REVIEWED) {
    if (IR_PIN >= 0) pinMode(IR_PIN, INPUT);
    if (HX_DATA_PIN >= 0 && HX_CLOCK_PIN >= 0) { pinMode(HX_DATA_PIN, INPUT); pinMode(HX_CLOCK_PIN, OUTPUT); digitalWrite(HX_CLOCK_PIN, LOW); }
    if (ULTRASONIC_TRIGGER_PIN >= 0 && ULTRASONIC_ECHO_PIN >= 0) { pinMode(ULTRASONIC_TRIGGER_PIN, OUTPUT); digitalWrite(ULTRASONIC_TRIGGER_PIN, LOW); pinMode(ULTRASONIC_ECHO_PIN, INPUT); }
  }
}

void loop() {
  // Incoming bytes never execute commands. There is no motor-control code in this image.
  for (int n=0; n<256 && Serial.available(); ++n) Serial.read();
  uint32_t now = millis();
  if (WIRING_REVIEWED && IR_PIN >= 0 && (IR_ACTIVE_LEVEL == LOW || IR_ACTIVE_LEVEL == HIGH)) {
    int candidate = digitalRead(IR_PIN) == IR_ACTIVE_LEVEL;
    if (candidate != irCandidate) { irCandidate=candidate; irChanged=now; }
    if (now-irChanged >= 100) irStable=irCandidate; // Candidate debounce, subject to bench validation.
  }
  if (now-lastSample < 500) { delay(5); return; }
  lastSample=now;
  int32_t raw=0; bool haveRaw=hxSample(raw);
  char rawText[24]="null", gramsText[32]="null", distanceText[32]="null";
  const char *full="null";
  if (haveRaw) {
    snprintf(rawText,sizeof(rawText),"%ld",(long)raw);
    if (CALIBRATION_REVIEWED && isfinite(HX_COUNTS_PER_GRAM) && fabs(HX_COUNTS_PER_GRAM)>0.000001 && isfinite(HX_TARE_RAW))
      snprintf(gramsText,sizeof(gramsText),"%.4f",(raw-HX_TARE_RAW)/HX_COUNTS_PER_GRAM);
  }
  if (WIRING_REVIEWED && ULTRASONIC_TRIGGER_PIN >= 0 && ULTRASONIC_ECHO_PIN >= 0) {
    digitalWrite(ULTRASONIC_TRIGGER_PIN,LOW); delayMicroseconds(2);
    digitalWrite(ULTRASONIC_TRIGGER_PIN,HIGH); delayMicroseconds(10); digitalWrite(ULTRASONIC_TRIGGER_PIN,LOW);
    unsigned long duration=pulseIn(ULTRASONIC_ECHO_PIN,HIGH,25000);
    if (duration) {
      double cm=duration*0.0343/2; // Candidate model: verify sensor, temperature and installation.
      snprintf(distanceText,sizeof(distanceText),"%.3f",cm);
      if (BIN_THRESHOLD_REVIEWED && BIN_FULL_DISTANCE_CM>0) full=cm<=BIN_FULL_DISTANCE_CM?"true":"false";
    }
  }
  Serial.printf("{\"protocol\":\"smartcycle-telemetry-1\",\"bootId\":\"%s\",\"sequence\":%lu,\"uptimeMs\":%lu,\"sensors\":{\"presence\":%s,\"hx711Raw\":%s,\"grams\":%s,\"distanceCm\":%s,\"binFull\":%s}}\n",bootId,(unsigned long)sequenceNumber++,(unsigned long)now,irStable<0?"null":irStable?"true":"false",rawText,gramsText,distanceText,full);
}
