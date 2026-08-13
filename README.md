# ParkSYS — Single-Slot Smart Parking

ParkSYS monitors one parking bay with an ESP32 and HC-SR04, controls local red/green LEDs, securely updates Supabase, and displays the verified state on [park-sys.vercel.app](https://park-sys.vercel.app).

## Architecture

```text
HC-SR04
   ↓
ESP32 + red/green LEDs
   ↓ HTTPS + device token
Supabase device-update Edge Function
   ↓
parking_slots row ID 1
   ↓ read-only RLS
ParkSYS website
```

The browser never contacts the ESP32 and cannot modify the database. The ESP32 never receives the Supabase service-role key.

## Wiring

Disconnect power before changing wiring.

| Part | Connection | ESP32 |
| --- | --- | ---: |
| HC-SR04 | VCC | 5V/VIN |
| HC-SR04 | TRIG | GPIO 18 |
| HC-SR04 | ECHO through divider | GPIO 19 |
| HC-SR04 | GND | common GND |
| Red LED | anode through resistor | GPIO 25 |
| Green LED | anode through resistor | GPIO 26 |
| Both LEDs | cathode | common GND |

> **Voltage warning:** HC-SR04 ECHO is 5 V. Never connect it directly to an ESP32 GPIO. Use a voltage divider or level shifter to reduce it to about 3.3 V. A common divider uses 1 kΩ from ECHO to the GPIO junction and 2 kΩ from the junction to ground. Verify the voltage before connecting the ESP32.

## Supabase database and security

Project URL: `https://yukdgdvremgwkcomvrsf.supabase.co`

Run the complete [`supabase.sql`](supabase.sql) in Supabase Dashboard → SQL Editor. It:

- creates and seeds only `1 | Slot 1 | available`;
- safely removes the legacy row with `delete from public.parking_slots where id = 2;`;
- retains the server-owned `last_updated` trigger;
- enables RLS;
- grants anonymous users SELECT only;
- grants no public insert, update, or delete access.

Confirm an anonymous SELECT succeeds and an anonymous PATCH fails. If SELECT is denied, check that `public` is exposed under the project's Data API settings; the SQL already grants schema usage and table SELECT.

### Deploy the protected device endpoint

Generate a random device token:

```sh
openssl rand -hex 32
```

Then link and deploy with the Supabase CLI:

```sh
supabase login
supabase link --project-ref yukdgdvremgwkcomvrsf
supabase secrets set DEVICE_TOKEN='PASTE_THE_RANDOM_TOKEN'
supabase functions deploy device-update --no-verify-jwt
```

JWT verification is disabled only because the ESP32 authenticates with the separately validated `x-device-token`. The Edge Function accepts only integer `slot_id: 1`, validates status/distance, and rejects all other IDs before privileged database access. Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the hosted function; neither belongs in firmware or frontend code.

Smoke-test it:

```sh
read -s PARKSYS_DEVICE_TOKEN
curl --fail-with-body \
  -X POST 'https://yukdgdvremgwkcomvrsf.supabase.co/functions/v1/device-update' \
  -H 'content-type: application/json' \
  -H "x-device-token: ${PARKSYS_DEVICE_TOKEN}" \
  --data '{"slot_id":1,"status":"available","distance_cm":80}'
unset PARKSYS_DEVICE_TOKEN
```

Expected: HTTP 200 and `{"ok":true,"slot_id":1}`. A wrong token returns 401; `slot_id: 2` returns 400.

## Firmware setup

Copy the ignored secrets template:

```sh
cp firmware/secrets.example.h firmware/secrets.h
```

Fill `WIFI_SSID`, `WIFI_PASSWORD`, `DEVICE_TOKEN`, and the current root CA PEM in `firmware/secrets.h`. Keep the existing function URL. The real file is ignored by Git; never commit Wi-Fi credentials, tokens, private keys, or service-role credentials.

In Arduino IDE:

1. Install the Espressif ESP32 board package.
2. Open `firmware/parksys_esp32.ino`.
3. Select the exact ESP32 board and port.
4. Click **Verify**, then **Upload**.
5. Open Serial Monitor at 115200 baud.
6. Confirm Wi-Fi connection, distance/timeout logs, Slot 1 state, and HTTP 2xx updates.

The firmware takes five readings and uses the median when at least three are valid. It enters occupied at or below 20 cm, exits only above 24 cm, and requires three consistent filtered cycles. Invalid readings retain the stable state. Updates are sent on transitions, retried after failure, and refreshed every 60 seconds. This is occupancy detection: a stationary car continues measuring below the threshold and remains occupied.

## Website configuration and behavior

In [`config.js`](config.js), replace `YOUR_SUPABASE_PUBLISHABLE_KEY` with the project's publishable/legacy anon key. This key is public and constrained by RLS; never use a secret/service-role key.

The page polls approximately every three seconds using an explicit `id=eq.1` filter. A legacy row cannot affect counters. It shows:

- **SYSTEM ONLINE** when the request succeeds and Slot 1 is fresh;
- **STALE SENSOR DATA** when Slot 1 has not heartbeated for two minutes;
- **CONNECTION ISSUE** when configuration, network, response, or validation fails.

After a successful load, failures preserve the last verified snapshot. Before the first valid load, counts and Slot 01 remain unknown; failures never imply availability.

## Calibration

1. Record empty-bay readings in Serial Monitor.
2. Park the actual car/representative target and record occupied readings.
3. Put `ENTER_OCCUPIED_CM` between those clusters.
4. Keep `EXIT_OCCUPIED_CM` several centimeters higher for hysteresis.
5. Recompile and repeat at different target positions.

If measurements time out, inspect power, common ground, TRIG/ECHO, the divider, and sensor alignment. Do not translate timeouts into a large “available” distance.

## Acceptance tests

### Test A — Empty

1. Leave the bay empty and wait for three stable cycles.
2. Confirm Serial shows a valid distance above 24 cm and `AVAILABLE`.
3. Confirm physical green is ON and red is OFF.
4. Confirm Supabase row ID 1 is `available` with a recent timestamp.
5. Confirm the website shows Total 1, Available 1, Occupied 0, and green `SLOT 01 — AVAILABLE`.

### Test B — Stationary car parked

1. Place a car in front of the sensor and wait for three readings at/below 20 cm.
2. Confirm physical green is OFF and red is ON.
3. Confirm Supabase row ID 1 is `occupied`.
4. Confirm the website shows Total 1, Available 0, Occupied 1, and red `SLOT 01 — OCCUPIED`.
5. Leave the car completely stationary for several minutes. The LED, database, and website must remain occupied while heartbeats refresh `last_updated`.
6. Remove the car and confirm three exit readings restore Test A.

### Offline/stale recovery

While the car is occupied, disconnect Wi-Fi. The local red LED and occupied state must remain. The website must retain the last state and warn when stale rather than show available. Reconnect Wi-Fi and confirm the retry/heartbeat restores a fresh timestamp.

## Vercel deployment

The site is static and deploys from the repository root without a build command or Vercel secrets.

1. Commit the public publishable key in `config.js`.
2. Merge the PR into the Vercel production branch.
3. Wait for a successful deployment.
4. Open [park-sys.vercel.app](https://park-sys.vercel.app) privately.
5. Verify desktop, tablet, mobile, and approximately 320 px width.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Sensor timeout | 5 V, common ground, GPIO 18/19, divider, alignment |
| ESP32 resets/heats | Disconnect; check shorts and ensure 5 V ECHO is reduced |
| State flickers | Recalibrate thresholds or increase consistent readings |
| Stationary car becomes available | Confirm measured distance stays below threshold; invalid readings should retain state |
| Wrong LED | Polarity/resistor; occupied = red, available = green |
| HTTP 401 | Device token differs between Supabase and `secrets.h` |
| HTTP 400 | Payload must use ID 1, lowercase status, and null or 2–400 cm distance |
| HTTP/TLS failure | Wi-Fi, function URL, current root CA certificate |
| Website connection issue | Publishable key, Data API exposure, RLS/grants, browser network console |
| Website stale | ESP32 has not successfully heartbeated row 1 in two minutes |

## Automated checks

```sh
npm test
c++ -std=c++17 -Wall -Wextra -pedantic tests/occupancy_logic_test.cpp -o /tmp/parksys-occupancy-test
/tmp/parksys-occupancy-test
npx --yes deno test supabase/functions/device-update/validation_test.ts
npx --yes deno check supabase/functions/device-update/index.ts
```

These verify dashboard logic, security hygiene, endpoint validation, and platform-neutral occupancy behavior. Physical wiring, firmware compilation for the exact board, live Supabase/Vercel deployment, real authentication, and sensor calibration still require the hardware owner.
