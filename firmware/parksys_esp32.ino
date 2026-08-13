#include <WiFi.h>
#include <HTTPClient.h>

const char* WIFI_SSID = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* SUPABASE_URL = "https://YOUR_PROJECT.supabase.co";
const char* SUPABASE_KEY = "YOUR_DEVICE_CREDENTIAL";

const int TRIG_1=18, ECHO_1=19, RED_1=25, GREEN_1=26;
// Replace these Slot 2 placeholders with your final wiring.
const int TRIG_2=32, ECHO_2=33, RED_2=27, GREEN_2=14;

const float OCCUPIED_DISTANCE_CM=20.0;
const int SAMPLES=5;
bool prev1=false, prev2=false, init1=false, init2=false;

float readOnce(int trig,int echo){
  digitalWrite(trig,LOW); delayMicroseconds(3);
  digitalWrite(trig,HIGH); delayMicroseconds(10);
  digitalWrite(trig,LOW);
  unsigned long us=pulseIn(echo,HIGH,30000);
  return us ? us*0.0343/2.0 : 999.0;
}

float stableDistance(int trig,int echo){
  float total=0; int valid=0;
  for(int i=0;i<SAMPLES;i++){
    float d=readOnce(trig,echo);
    if(d>2 && d<400){ total+=d; valid++; }
    delay(45);
  }
  return valid ? total/valid : 999.0;
}

void setLights(bool occupied,int redPin,int greenPin){
  digitalWrite(redPin,occupied?HIGH:LOW);
  digitalWrite(greenPin,occupied?LOW:HIGH);
}

void updateCloud(int slot,bool occupied,float distance){
  if(WiFi.status()!=WL_CONNECTED) return;
  HTTPClient http;
  String url=String(SUPABASE_URL)+"/rest/v1/parking_slots?id=eq."+String(slot);
  http.begin(url);
  http.addHeader("Content-Type","application/json");
  http.addHeader("apikey",SUPABASE_KEY);
  http.addHeader("Authorization",String("Bearer ")+SUPABASE_KEY);
  http.addHeader("Prefer","return=minimal");
  String body="{\"status\":\"";
  body += occupied ? "occupied" : "available";
  body += "\",\"distance_cm\":"+String(distance,1)+"}";
  int code=http.PATCH(body);
  Serial.printf("Slot %d update HTTP %d\n",slot,code);
  http.end();
}

void processSlot(int id,int trig,int echo,int redPin,int greenPin,bool &previous,bool &initialized){
  float d=stableDistance(trig,echo);
  bool occupied=d<=OCCUPIED_DISTANCE_CM;
  setLights(occupied,redPin,greenPin);
  Serial.printf("Slot %d %.1f cm %s\n",id,d,occupied?"OCCUPIED":"AVAILABLE");
  if(!initialized || occupied!=previous){
    updateCloud(id,occupied,d);
    previous=occupied; initialized=true;
  }
}

void setup(){
  Serial.begin(115200);
  pinMode(TRIG_1,OUTPUT); pinMode(ECHO_1,INPUT); pinMode(RED_1,OUTPUT); pinMode(GREEN_1,OUTPUT);
  pinMode(TRIG_2,OUTPUT); pinMode(ECHO_2,INPUT); pinMode(RED_2,OUTPUT); pinMode(GREEN_2,OUTPUT);
  WiFi.begin(WIFI_SSID,WIFI_PASSWORD);
  while(WiFi.status()!=WL_CONNECTED){ delay(500); Serial.print("."); }
  Serial.println("\nWi-Fi connected");
}

void loop(){
  processSlot(1,TRIG_1,ECHO_1,RED_1,GREEN_1,prev1,init1);
  delay(100);
  processSlot(2,TRIG_2,ECHO_2,RED_2,GREEN_2,prev2,init2);
  delay(500);
}
