// E.CO SmartCycle USB sensor firmware. No Wi-Fi, accounts, points, servo library or gate claims.
// Target: ESP32 Dev Module, Arduino-ESP32 core 3.x, ArduinoJson 7.x.
#include <Arduino.h>
#include <ArduinoJson.h>
#include <esp_system.h>
#include <math.h>
#if __has_include("board_config.h")
#include "board_config.h"
#else
#include "board_config.example.h"
#endif
#include "servo_config.example.h"

// Raw ADC counts: grams are calibrated on the host, not on this board.
#ifndef WEIGHT_BEEP_CHANGE_COUNTS
#define WEIGHT_BEEP_CHANGE_COUNTS 2000
#endif
static_assert(WEIGHT_BEEP_CHANGE_COUNTS > 0, "Weight beep threshold must be positive");

// Catch accidental pin collisions before upload. GPIO26 remains reserved and
// is never initialized, even when the wiring review flag is enabled.
constexpr int sensorPins[] = {IR_PIN, HX_DATA_PIN, HX_CLOCK_PIN, ULTRASONIC_TRIGGER_PIN, ULTRASONIC_ECHO_PIN, BUZZER_PIN};
constexpr bool distinctSensorPins() {
  for (int i=0;i<6;i++) {
    if (sensorPins[i]==26) return false;
    for (int j=i+1;j<6;j++) if (sensorPins[i]==sensorPins[j]) return false;
  }
  return true;
}
static_assert(distinctSensorPins(), "Sensor GPIOs must be distinct and must not use servo GPIO26");

const char *PROTOCOL = "smartcycle-usb-1";
char bootId[33], operationId[37] = "";
uint32_t serialSequence = 0, lastSample = 0, irChanged = 0, rawAt = 0, rawSentAt = 0, beepUntil = 0, commandStarted = 0;
int irCandidate = -1, irStable = -1;
int32_t latestRaw = 0;
bool haveRaw = false, bound = false, inhibited = true, dropping = false, audioReady = false;
int32_t weightBeepBaseline = 0;
int weightChangeDirection = 0;
uint8_t weightChangeSamples = 0;
bool weightBaselineReady = false, weightHasBeeped = false;
uint32_t weightBeepAt = 0;
uint8_t beepRemaining = 0;
bool beepSounding = false;
uint32_t beepFrequency = 2000;
char input[1025]; size_t inputLength = 0;
struct Receipt { String id; uint32_t hash = 0; bool accepted = false; } receipts[16];
uint8_t receiptCursor = 0;

uint32_t fingerprint(const char *text) { uint32_t h = 2166136261u; while (*text) { h ^= (uint8_t)*text++; h *= 16777619u; } return h; }
bool uuid(const char *id) {
  if (!id || strlen(id) != 36) return false;
  for (int i=0; i<36; i++) if ((i==8 || i==13 || i==18 || i==23) ? id[i]!='-' : !isxdigit((unsigned char)id[i])) return false;
  return true;
}
void envelope(JsonDocument &doc, const char *type, const char *operation) {
  doc["protocolVersion"] = PROTOCOL; doc["boardId"] = BOARD_ID; doc["bootId"] = bootId;
  doc["sequence"] = serialSequence++; doc["uptimeMs"] = millis(); doc["type"] = type;
  if (operation && operation[0]) doc["operationId"] = operation; else doc["operationId"] = nullptr;
}
void emit(JsonDocument &doc) { serializeJson(doc, Serial); Serial.write('\n'); }
void ack(const char *id, const char *action, const char *operation, bool accepted) {
  JsonDocument doc; envelope(doc, "ack", operation);
  doc["payload"]["commandId"] = id; doc["payload"]["action"] = action; doc["payload"]["accepted"] = accepted; emit(doc);
}
void beep(const char *pattern) {
  if (!audioReady) return;
  const uint32_t frequency = !strcmp(pattern,"detected") ? 1600 : !strcmp(pattern,"measured") ? 2000 : 2400;
  beepFrequency=frequency;
  beepRemaining=!strcmp(pattern,"detected") ? 1 : !strcmp(pattern,"measured") ? 2 : 3;
  beepSounding=true; ledcWriteTone(BUZZER_PIN,frequency); beepUntil=millis()+160;
}
void command(const char *line) {
  JsonDocument doc;
  if (deserializeJson(doc,line,DeserializationOption::NestingLimit(4)) || !doc.is<JsonObject>() || doc.size()!=6) return;
  const char *version=doc["protocolVersion"] | "", *id=doc["commandId"] | "", *boot=doc["bootId"] | "";
  const char *action=doc["action"] | "", *operation=doc["operationId"] | "";
  if (strcmp(version,PROTOCOL) || strcmp(boot,bootId) || !uuid(id) || !doc["payload"].is<JsonObject>()) return;
  bool supported = !strcmp(action,"hello") || !strcmp(action,"bind_operation") || !strcmp(action,"inhibit") || !strcmp(action,"clear_operation") || !strcmp(action,"beep");
  if (!supported) return; // No motor or arbitrary-pin action exists.
  uint32_t hash=fingerprint(line);
  for (auto &receipt:receipts) if (receipt.id==id) { ack(id,action,operation,receipt.hash==hash && receipt.accepted); return; }
  JsonObject payload=doc["payload"].as<JsonObject>(); bool accepted=false;
  if (!strcmp(action,"hello") && doc["operationId"].isNull() && payload.size()==0) accepted=true;
  else if (!strcmp(action,"bind_operation") && uuid(operation) && payload.size()==0 && (!bound || !strcmp(operation,operationId))) {
    strlcpy(operationId,operation,sizeof(operationId)); bound=true; inhibited=false; accepted=true;
  } else if (!strcmp(action,"clear_operation") && uuid(operation) && payload.size()==0 && (!bound || !strcmp(operation,operationId))) { bound=false; inhibited=true; accepted=true;
  } else if (bound && !strcmp(operation,operationId)) {
    if (!strcmp(action,"inhibit") && payload.size()==0) { inhibited=true; accepted=true; }
    else if (!strcmp(action,"clear_operation") && payload.size()==0) { bound=false; inhibited=true; accepted=true; }
    else if (!strcmp(action,"beep") && !inhibited && payload.size()==1) {
      const char *pattern=payload["pattern"] | "";
      if (!strcmp(pattern,"detected") || !strcmp(pattern,"measured") || !strcmp(pattern,"observed")) { beep(pattern); accepted=true; }
    }
  }
  receipts[receiptCursor] = {String(id),hash,accepted}; receiptCursor=(receiptCursor+1)%16;
  // This is command receipt only, never a gate movement or deposit confirmation.
  ack(id,action,operation,accepted);
  if (!bound) operationId[0]='\0';
}
bool hxSample(int32_t &value) {
  if (!WIRING_REVIEWED || digitalRead(HX_DATA_PIN)!=LOW) return false;
  uint32_t raw=0;
  noInterrupts();
  for (int i=0;i<24;i++) {
    digitalWrite(HX_CLOCK_PIN,HIGH); delayMicroseconds(1);
    raw=(raw<<1)|digitalRead(HX_DATA_PIN);
    digitalWrite(HX_CLOCK_PIN,LOW); delayMicroseconds(1);
  }
  digitalWrite(HX_CLOCK_PIN,HIGH); delayMicroseconds(1); digitalWrite(HX_CLOCK_PIN,LOW);
  interrupts(); // Channel A, gain 128. Verify module and timing on the physical installation.
  if (raw==0x7fffff || raw==0x800000) { haveRaw=false; return false; }
  value=(raw&0x800000)?(int32_t)(raw|0xff000000):(int32_t)raw;
  return true;
}
void setup() {
  Serial.begin(115200);
  for (int i=0;i<4;i++) snprintf(bootId+i*8,9,"%08lx",(unsigned long)esp_random());
  if (WIRING_REVIEWED) {
    pinMode(IR_PIN,INPUT); pinMode(HX_DATA_PIN,INPUT); pinMode(HX_CLOCK_PIN,OUTPUT); digitalWrite(HX_CLOCK_PIN,LOW);
    pinMode(ULTRASONIC_TRIGGER_PIN,OUTPUT); digitalWrite(ULTRASONIC_TRIGGER_PIN,LOW); pinMode(ULTRASONIC_ECHO_PIN,INPUT);
    if (AUDIO_ENABLED) { audioReady=ledcAttach(BUZZER_PIN,2000,8); if (audioReady) ledcWriteTone(BUZZER_PIN,0); }
  }
}
void loop() {
  uint32_t now=millis();
  if (beepUntil && (int32_t)(now-beepUntil)>=0) {
    if (beepSounding) {
      if (audioReady) ledcWriteTone(BUZZER_PIN,0);
      beepSounding=false; if (beepRemaining) beepRemaining--;
      beepUntil=beepRemaining ? now+160 : 0;
    } else {
      if (audioReady) ledcWriteTone(BUZZER_PIN,beepFrequency);
      beepSounding=true; beepUntil=now+160;
    }
  }
  for (int count=0;count<256 && Serial.available();count++) {
    char c=Serial.read();
    if (c=='\n') { if (!dropping && inputLength) { input[inputLength]='\0'; command(input); } inputLength=0; dropping=false; commandStarted=0; }
    else if (!dropping) {
      if (!inputLength) commandStarted=now;
      if (inputLength>=sizeof(input)-1) { dropping=true; inputLength=0; } else input[inputLength++]=c;
    }
  }
  if (commandStarted && now-commandStarted>1000) { dropping=true; inputLength=0; commandStarted=0; }
  if (WIRING_REVIEWED) {
    int candidate=digitalRead(IR_PIN)==IR_ACTIVE_LEVEL;
    if (candidate!=irCandidate) { irCandidate=candidate; irChanged=now; }
    if (now-irChanged>=100 && irStable!=irCandidate) {
      irStable=irCandidate;
      // One bounded local beep per debounced obstruction, including bench tests.
      if (irStable==1 && !bound) beep("detected");
    }
    int32_t value;
    if (hxSample(value)) {
      // Re-establish the baseline after missing data; never beep for the first reading.
      if (!weightBaselineReady || !haveRaw || now-rawAt>200) {
        weightBeepBaseline=value; weightBaselineReady=true;
        weightChangeSamples=0; weightChangeDirection=0;
      } else {
        const int64_t delta=(int64_t)value-weightBeepBaseline;
        const int direction=delta>=WEIGHT_BEEP_CHANGE_COUNTS ? 1 : delta<=-WEIGHT_BEEP_CHANGE_COUNTS ? -1 : 0;
        if (!direction) { weightChangeSamples=0; weightChangeDirection=0; }
        else {
          if (direction!=weightChangeDirection) { weightChangeDirection=direction; weightChangeSamples=0; }
          if (weightChangeSamples<3) weightChangeSamples++;
          if (weightChangeSamples>=3) {
            weightBeepBaseline=value; weightChangeSamples=0; weightChangeDirection=0;
            if (!weightHasBeeped || now-weightBeepAt>=1000) {
              if (!bound) beep("measured"); weightBeepAt=now; weightHasBeeped=true;
            }
          }
        }
      }
      latestRaw=value; rawAt=now; haveRaw=true;
    }
  }
  if (now-lastSample<120) { delay(1); return; }
  lastSample=now;
  JsonDocument doc; envelope(doc,"sample",bound?operationId:nullptr);
  if (irStable<0) doc["payload"]["presence"]=nullptr; else doc["payload"]["presence"]=irStable==1;
  if (haveRaw && now-rawAt<=200 && rawAt!=rawSentAt) { doc["payload"]["raw"]=latestRaw; rawSentAt=rawAt; }
  else doc["payload"]["raw"]=nullptr;
  doc["payload"]["distanceCm"]=nullptr;
  if (WIRING_REVIEWED) {
    digitalWrite(ULTRASONIC_TRIGGER_PIN,LOW); delayMicroseconds(2); digitalWrite(ULTRASONIC_TRIGGER_PIN,HIGH); delayMicroseconds(10); digitalWrite(ULTRASONIC_TRIGGER_PIN,LOW);
    unsigned long duration=pulseIn(ULTRASONIC_ECHO_PIN,HIGH,25000);
    double cm=duration*0.0343/2;
    if (duration && isfinite(cm) && cm>=2 && cm<=400) doc["payload"]["distanceCm"]=cm;
  }
  emit(doc);
}
