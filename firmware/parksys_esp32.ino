#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include "occupancy_logic.h"
#include "secrets.h"

const int TRIG_1 = 18;
const int ECHO_1 = 19;
const int RED_1 = 25;
const int GREEN_1 = 26;
const int TRIG_2 = 22;
const int ECHO_2 = 23;
const int RED_2 = 32;
const int GREEN_2 = 33;

const float ENTER_OCCUPIED_CM = 20.0f;
const float EXIT_OCCUPIED_CM = 24.0f;
const unsigned REQUIRED_CONSISTENT_READINGS = 3;
const int SAMPLE_COUNT = 5;
const int MIN_VALID_SAMPLES = 3;
const unsigned long ECHO_TIMEOUT_US = 30000;
const unsigned long SENSOR_QUIET_MS = 80;
const unsigned long HEARTBEAT_MS = 60000;
const unsigned long WIFI_RETRY_MS = 10000;

struct SlotRuntime {
  int id;
  int trig;
  int echo;
  int red;
  int green;
  OccupancyTracker tracker;
  float lastDistance = 0;
  bool hasDistance = false;
  bool pending = false;
  unsigned long lastCloudSuccess = 0;

  SlotRuntime(int slotId, int trigPin, int echoPin, int redPin, int greenPin)
      : id(slotId), trig(trigPin), echo(echoPin), red(redPin), green(greenPin),
        tracker(ENTER_OCCUPIED_CM, EXIT_OCCUPIED_CM, REQUIRED_CONSISTENT_READINGS) {}
};

SlotRuntime slot1(1, TRIG_1, ECHO_1, RED_1, GREEN_1);
SlotRuntime slot2(2, TRIG_2, ECHO_2, RED_2, GREEN_2);
unsigned long lastWifiAttempt = 0;

const char* stateName(OccupancyState state) {
  if (state == OccupancyState::Occupied) return "OCCUPIED";
  if (state == OccupancyState::Available) return "AVAILABLE";
  return "UNKNOWN";
}

float readOnceCm(int trig, int echo) {
  digitalWrite(trig, LOW);
  delayMicroseconds(3);
  digitalWrite(trig, HIGH);
  delayMicroseconds(10);
  digitalWrite(trig, LOW);
  unsigned long duration = pulseIn(echo, HIGH, ECHO_TIMEOUT_US);
  if (duration == 0) return NAN;
  float distance = duration * 0.0343f / 2.0f;
  return distance >= 2.0f && distance <= 400.0f ? distance : NAN;
}

bool readFilteredDistance(const SlotRuntime& slot, float& result) {
  float values[SAMPLE_COUNT];
  int count = 0;
  for (int sample = 0; sample < SAMPLE_COUNT; ++sample) {
    float distance = readOnceCm(slot.trig, slot.echo);
    if (!isnan(distance)) values[count++] = distance;
    delay(SENSOR_QUIET_MS);
  }
  if (count < MIN_VALID_SAMPLES) return false;
  for (int i = 1; i < count; ++i) {
    float value = values[i];
    int position = i - 1;
    while (position >= 0 && values[position] > value) {
      values[position + 1] = values[position];
      --position;
    }
    values[position + 1] = value;
  }
  result = values[count / 2];
  return true;
}

void updateLights(const SlotRuntime& slot) {
  OccupancyState state = slot.tracker.state();
  digitalWrite(slot.red, state == OccupancyState::Occupied ? HIGH : LOW);
  digitalWrite(slot.green, state == OccupancyState::Available ? HIGH : LOW);
}

void connectWifiIfNeeded() {
  if (WiFi.status() == WL_CONNECTED) return;
  unsigned long now = millis();
  if (lastWifiAttempt != 0 && now - lastWifiAttempt < WIFI_RETRY_MS) return;
  lastWifiAttempt = now;
  Serial.printf("Wi-Fi: connecting to %s\n", WIFI_SSID);
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

bool sendCloudUpdate(SlotRuntime& slot) {
  if (WiFi.status() != WL_CONNECTED || slot.tracker.state() == OccupancyState::Unknown) return false;
  WiFiClientSecure client;
  client.setCACert(SUPABASE_ROOT_CA);
  HTTPClient http;
  if (!http.begin(client, SUPABASE_FUNCTION_URL)) {
    Serial.printf("Slot %d cloud update failed: invalid endpoint\n", slot.id);
    return false;
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-token", DEVICE_TOKEN);
  String body = "{\"slot_id\":" + String(slot.id) + ",\"status\":\"";
  body += slot.tracker.state() == OccupancyState::Occupied ? "occupied" : "available";
  body += "\",\"distance_cm\":";
  body += slot.hasDistance ? String(slot.lastDistance, 1) : "null";
  body += "}";
  int code = http.POST(body);
  bool success = code >= 200 && code < 300;
  Serial.printf("Slot %d cloud HTTP %d: %s\n", slot.id, code, success ? "success" : "failure");
  http.end();
  if (success) {
    slot.pending = false;
    slot.lastCloudSuccess = millis();
  }
  return success;
}

void processSlot(SlotRuntime& slot) {
  float distance = 0;
  bool valid = readFilteredDistance(slot, distance);
  if (valid) {
    slot.lastDistance = distance;
    slot.hasDistance = true;
    bool changed = slot.tracker.update(distance, true);
    if (changed) slot.pending = true;
    Serial.printf("Sensor %d: %.1f cm | Slot %d: %s | candidate %u/%u\n",
                  slot.id, distance, slot.id, stateName(slot.tracker.state()),
                  slot.tracker.candidateCount(), REQUIRED_CONSISTENT_READINGS);
  } else {
    slot.tracker.update(0, false);
    Serial.printf("Sensor %d: TIMEOUT/INVALID | Slot %d retained: %s\n",
                  slot.id, slot.id, stateName(slot.tracker.state()));
  }
  updateLights(slot);
  unsigned long now = millis();
  bool heartbeatDue = slot.tracker.state() != OccupancyState::Unknown &&
                      (slot.lastCloudSuccess == 0 || now - slot.lastCloudSuccess >= HEARTBEAT_MS);
  if (slot.pending || heartbeatDue) sendCloudUpdate(slot);
}

void setup() {
  Serial.begin(115200);
  for (SlotRuntime* slot : {&slot1, &slot2}) {
    pinMode(slot->trig, OUTPUT);
    pinMode(slot->echo, INPUT);
    pinMode(slot->red, OUTPUT);
    pinMode(slot->green, OUTPUT);
    digitalWrite(slot->red, LOW);
    digitalWrite(slot->green, LOW);
  }
  WiFi.mode(WIFI_STA);
  connectWifiIfNeeded();
}

void loop() {
  connectWifiIfNeeded();
  static wl_status_t previousWifi = WL_NO_SHIELD;
  wl_status_t currentWifi = WiFi.status();
  if (currentWifi != previousWifi) {
    if (currentWifi == WL_CONNECTED) Serial.printf("Wi-Fi connected. IP: %s\n", WiFi.localIP().toString().c_str());
    else Serial.printf("Wi-Fi disconnected (status %d); local occupancy remains active\n", currentWifi);
    previousWifi = currentWifi;
  }
  processSlot(slot1);
  delay(SENSOR_QUIET_MS);
  processSlot(slot2);
  delay(250);
}
