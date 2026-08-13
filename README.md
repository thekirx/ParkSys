# ParkSYS

ParkSYS is a two-bay smart-parking system. One ESP32 continuously measures both bays, drives local red/green LEDs, sends authenticated state changes and heartbeats to Supabase, and powers a responsive static dashboard at [park-sys.vercel.app](https://park-sys.vercel.app).

## 1. System architecture

```text
HC-SR04 #1 ----\
                -> ESP32 -> red/green LEDs
HC-SR04 #2 ----/      |
                       -> HTTPS + device token -> Supabase Edge Function
                                                   |
                                                   -> parking_slots
                                                          |
                                                          -> read-only website
```

The browser never contacts the ESP32. It can only select rows through Supabase RLS. The ESP32 never receives a database service-role key.

## 2–5. Wiring and GPIO assignments

Disconnect power before changing wiring. Both sensors share the ESP32 5V/VIN rail and common ground.

| Device | Connection | ESP32 |
| --- | --- | ---: |
| HC-SR04 #1 | VCC | 5V/VIN |
| HC-SR04 #1 | TRIG | GPIO 18 |
| HC-SR04 #1 | ECHO through divider | GPIO 19 |
| Slot 1 red LED | anode through resistor | GPIO 25 |
| Slot 1 green LED | anode through resistor | GPIO 26 |
| HC-SR04 #2 | VCC | 5V/VIN |
| HC-SR04 #2 | TRIG | GPIO 22 |
| HC-SR04 #2 | ECHO through divider | GPIO 23 |
| Slot 2 red LED | anode through resistor | GPIO 32 |
| Slot 2 green LED | anode through resistor | GPIO 33 |

Connect each LED cathode to common ground and use an appropriate current-limiting resistor.

> **5 V warning:** Never connect an HC-SR04 ECHO pin directly to an ESP32 GPIO. Each ECHO line needs its own voltage divider or logic-level shifter to reduce 5 V to approximately 3.3 V. A common divider uses 1 kΩ from ECHO to the GPIO junction and 2 kΩ from that junction to ground. Confirm values and voltage with a meter before connecting the ESP32.

Mount the sensors so a parked vehicle is inside their useful measuring cone. The firmware finishes all samples from Sensor 1, waits, then samples Sensor 2 to reduce ultrasonic cross-talk.

## 6. Wi-Fi and firmware secrets

Copy the example without editing the example itself:

```sh
cp firmware/secrets.example.h firmware/secrets.h
```

Fill these values in the ignored `firmware/secrets.h`:

- `WIFI_SSID`
- `WIFI_PASSWORD`
- `SUPABASE_FUNCTION_URL` (already points at this project)
- `DEVICE_TOKEN` (the same random value stored in Supabase)
- `SUPABASE_ROOT_CA` (the current PEM root CA that validates the project HTTPS certificate)

`firmware/secrets.h` is ignored by Git. Confirm with `git status` before every commit. Never paste a Wi-Fi password, device token, service-role key, or private key into any tracked file.

## 7–9. Supabase schema, configuration, and RLS

Project: `https://yukdgdvremgwkcomvrsf.supabase.co`

In Supabase Dashboard → **SQL Editor**, run the complete [`supabase.sql`](supabase.sql) file. It safely:

- creates/seeds Slots 1 and 2;
- restricts status to `available` or `occupied`;
- makes the database set `last_updated` on every update;
- enables RLS;
- revokes public mutation privileges;
- grants `anon` only schema usage and table SELECT;
- creates only an anonymous SELECT policy.

After running it, use the RLS tester or REST request with the publishable key to confirm SELECT succeeds. Confirm PATCH with the publishable key fails. If SELECT returns a permission error, open Project Settings → API/Data API and confirm `public` is exposed; the SQL already grants the required schema/table privileges.

The repository deliberately contains no anonymous UPDATE policy and no public `SECURITY DEFINER` update function.

## 10–11. Device authentication and updates

Generate a long random token locally. Do not use the example below as the token itself:

```sh
openssl rand -hex 32
```

Install the Supabase CLI, log in, link this repository to project `yukdgdvremgwkcomvrsf`, then set and deploy:

```sh
supabase login
supabase link --project-ref yukdgdvremgwkcomvrsf
supabase secrets set DEVICE_TOKEN='PASTE_THE_RANDOM_TOKEN'
supabase functions deploy device-update --no-verify-jwt
```

Supabase automatically supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to its hosted Edge Function. Do not create or copy those into firmware. JWT verification is intentionally disabled only for this function because the ESP32 uses the separately checked `x-device-token`; the function rejects a missing or incorrect token before database access.

Test the endpoint without putting the token in shell history where possible:

```sh
read -s PARKSYS_DEVICE_TOKEN
curl --fail-with-body \
  -X POST 'https://yukdgdvremgwkcomvrsf.supabase.co/functions/v1/device-update' \
  -H 'content-type: application/json' \
  -H "x-device-token: ${PARKSYS_DEVICE_TOKEN}" \
  --data '{"slot_id":1,"status":"available","distance_cm":80.0}'
unset PARKSYS_DEVICE_TOKEN
```

Expected response: `{"ok":true,"slot_id":1}`. A wrong token must return HTTP 401. The endpoint accepts only IDs 1/2, lowercase valid statuses, and a null or 2–400 cm distance.

The ESP32 sends immediately after a debounced state transition. It retries failed updates and refreshes each stable slot at least once per 60 seconds. This heartbeat lets the page identify stale sensor data without continuous unnecessary writes.

## 12. Website data flow

The static page polls Supabase every three seconds through the REST Data API. It validates that exactly Slots 1 and 2 are returned before replacing the display. It calculates total, available, and occupied counts from real rows.

Open `config.js` and replace `YOUR_SUPABASE_PUBLISHABLE_KEY` with the project's **publishable key** from Supabase Dashboard → Project Settings → API Keys. A publishable/legacy anon key is designed for public clients and is constrained by RLS. Never use a secret/service-role key.

System labels mean:

- **SYSTEM ONLINE:** the query succeeded and both slot heartbeats are under two minutes old;
- **STALE SENSOR DATA:** Supabase is reachable, but at least one slot is older than two minutes;
- **CONNECTION ISSUE:** the request failed, configuration is missing, or rows are invalid.

After the first successful load, failures preserve and label the last verified state. Before any valid load, the UI shows unknown values; it never converts missing data into available bays.

## 13. Calibrating distance

Defaults are 20 cm to enter occupied and greater than 24 cm to exit occupied. Three consistent filtered cycles are required.

1. Open Serial Monitor at 115200 baud.
2. Record empty-bay readings for each sensor.
3. Park the real vehicle or representative target and record occupied readings.
4. Place `ENTER_OCCUPIED_CM` between the occupied and empty clusters.
5. Keep `EXIT_OCCUPIED_CM` several centimeters higher to prevent threshold flicker.
6. Recompile, upload, and repeat at different target positions.

Timeouts/invalid sample groups retain the stable state. Do not “fix” a timeout by mapping it to a large available distance; inspect power, ground, ECHO dividers, alignment, and cross-talk instead.

## 14. Test Slot 1

1. Start with both spaces empty and wait for three stable cycles.
2. Confirm Slot 1 green is on/red off, row 1 is `available`, and its timestamp refreshes.
3. Put a stationary toy car in Slot 1.
4. Confirm Serial reports a distance at/below the entry threshold for three cycles.
5. Confirm Slot 1 red is on/green off, row 1 becomes `occupied`, and the page shows Available 1 / Occupied 1.
6. Leave the toy car stationary for several minutes. Slot 1 must remain occupied and heartbeats must refresh its timestamp.
7. Remove it and confirm three exit readings change it back to available.

## 15. Test Slot 2

Repeat the Slot 1 procedure using Sensor 2, GPIO 22/23, LEDs GPIO 32/33, and database row 2. Confirm Slot 1 does not change when only Slot 2 is exercised.

## 16. Test both spaces and failures

Run this exact sequence and inspect LEDs, Serial logs, Supabase rows/timestamps, cards, and counters at every step:

| Step | Slot 1 | Slot 2 | Available | Occupied |
| --- | --- | --- | ---: | ---: |
| Start | available | available | 2 | 0 |
| Park stationary car in Slot 1 | occupied | available | 1 | 1 |
| Add car to Slot 2 | occupied | occupied | 0 | 2 |
| Remove Slot 1 car | available | occupied | 1 | 1 |
| Remove both | available | available | 2 | 0 |

Then disconnect Wi-Fi while a bay is occupied. Its red LED and local occupied state must remain. The website must retain the last value, first becoming stale and/or showing a connection warning rather than claiming the bay is available. Reconnect Wi-Fi and confirm a retry/heartbeat restores fresh timestamps.

## Arduino IDE build and upload

1. Install Arduino IDE and the Espressif ESP32 board package.
2. Open `firmware/parksys_esp32.ino`.
3. Ensure `occupancy_logic.h` and your ignored `secrets.h` are in the same folder.
4. Select the exact ESP32 board and port.
5. Click **Verify** before upload. Fix every compile error; repository verification could not compile the sketch because Arduino CLI/ESP32 core was unavailable.
6. Upload, then open Serial Monitor at 115200 baud.
7. Confirm Wi-Fi, both distances/timeouts, both stable states, HTTP 2xx responses, and cloud success logs.

## 17. Vercel deployment

The site remains framework-free and deploys from the repository root.

1. Put the public publishable key in `config.js`.
2. Commit and push the verified branch or merge it into the Vercel production branch.
3. In Vercel, keep the project root at the repository root and use no build command/output override for this static site.
4. Wait for a successful production deployment.
5. Open [park-sys.vercel.app](https://park-sys.vercel.app) in a private window and verify the label is not `CONNECTION ISSUE`.
6. Test desktop, tablet, mobile, and a phone width near 320 px.

No Vercel secret environment variables are required by this static implementation. The Supabase publishable key is public; authorization comes from RLS.

## 18. Troubleshooting

| Symptom | Checks |
| --- | --- |
| Sensor always times out | 5 V power, common ground, correct TRIG/ECHO, divider continuity, sensor alignment |
| ESP32 resets or heats | Disconnect immediately; check 5 V ECHO is not reaching GPIO and check shorts/polarity |
| Slots affect each other | Increase quiet delay, angle sensors apart, shorten sample bursts, improve mounting |
| State flickers near 20 cm | Measure real clusters; widen enter/exit hysteresis or increase consistent-readings count |
| Stationary car becomes available | Check actual distance remains below threshold and invalid readings retain state; this is occupancy, not motion logic |
| Wrong LED lights | Verify LED polarity/resistor and the exact GPIO table; occupied is red on, available is green on |
| HTTP 401 | `DEVICE_TOKEN` differs between `secrets.h` and Supabase secret; redeploy/rotate carefully |
| Negative HTTP code/TLS failure | Verify Wi-Fi, URL, clock/certificate, and the current root CA PEM |
| HTTP 400 | Inspect lowercase status, slot ID, JSON, and distance range |
| HTTP 502 | Check Edge Function logs, table/schema, service environment, and SQL setup |
| Website connection issue | Replace publishable-key placeholder; check browser console/network, RLS/grants, project availability |
| Website stale | ESP32 has not successfully heartbeated both rows in two minutes; inspect Wi-Fi and HTTP logs |
| SELECT works but public PATCH fails | Expected: the website is intentionally read-only |

To rotate a compromised device token, generate a new value, update the Supabase secret, redeploy the function, update only local `secrets.h`, and re-upload the ESP32. Expect device updates to fail between the server and firmware changes.

## Automated checks

```sh
npm test
c++ -std=c++17 -Wall -Wextra -pedantic tests/occupancy_logic_test.cpp -o /tmp/parksys-occupancy-test
/tmp/parksys-occupancy-test
npx --yes deno test supabase/functions/device-update/validation_test.ts
```

These checks cover dashboard behavior, credential hygiene, Edge Function validation, and platform-neutral occupancy logic. They do not prove sensor voltages, pin wiring, Wi-Fi reachability, firmware compilation for your exact board, Supabase deployment, or physical vehicle detection.
