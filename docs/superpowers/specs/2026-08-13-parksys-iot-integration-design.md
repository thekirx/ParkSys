# ParkSYS IoT Integration Design

## Objective

Complete the two-bay ParkSYS data path from stationary-vehicle detection through local LEDs and a protected Supabase update endpoint to a responsive, failure-aware production dashboard.

Physical hardware behavior cannot be verified in this repository. The implementation must therefore separate automated software verification from the manual ESP32, sensor, LED, Wi-Fi, and production-deployment checks Kirk must perform.

## Architecture

```text
HC-SR04 sensors -> ESP32 occupancy state -> local red/green LEDs
                              |
                              v
                    Supabase Edge Function
                              |
                              v
                 public.parking_slots (RLS)
                              |
                              v
                  static ParkSYS dashboard
```

The browser never communicates with the ESP32. It uses only the Supabase project URL and a publishable/anonymous key to read `parking_slots`. It has no write policy.

The ESP32 calls an Edge Function over HTTPS. A device token is supplied in an `x-device-token` header. The function compares it to a Supabase-managed secret, validates the payload, and uses a server-only Supabase credential to update one of the two permitted rows. Neither the server credential nor the device token is committed or exposed to the browser.

## Hardware Mapping

One ESP32 controls both bays. The confirmed GPIO assignments are:

| Function | GPIO |
| --- | ---: |
| Slot 1 HC-SR04 TRIG | 18 |
| Slot 1 HC-SR04 ECHO | 19 |
| Slot 1 red LED | 25 |
| Slot 1 green LED | 26 |
| Slot 2 HC-SR04 TRIG | 22 |
| Slot 2 HC-SR04 ECHO | 23 |
| Slot 2 red LED | 32 |
| Slot 2 green LED | 33 |

Both HC-SR04 modules use the 5 V/VIN power rail and common ground. Each 5 V ECHO output must pass through its own voltage divider or level shifter before reaching the ESP32 input. The two sensors are triggered sequentially with a quiet interval to reduce cross-talk.

## Firmware Design

### Configuration and secrets

Committed firmware contains functional constants and includes a local `secrets.h`. A committed `secrets.example.h` documents `WIFI_SSID`, `WIFI_PASSWORD`, `SUPABASE_FUNCTION_URL`, the public Supabase key required by the function gateway if applicable, and `DEVICE_TOKEN`. The real `secrets.h` is ignored by Git.

### Distance filtering

Each sensor is sampled several times in sequence. Valid readings are restricted to the HC-SR04 operating range and summarized with a robust filter so one outlier cannot flip state. Slot 1 completes its sample group before Slot 2 begins. Sensor triggers never overlap.

A pulse timeout is an invalid sample, not a long-distance result. If a sample group has too few valid readings, the firmware retains that slot's previous occupancy state, indicates an invalid reading in Serial output, and does not falsely mark the slot available.

### Occupancy state

The initial calibration uses two thresholds:

- enter occupied at distance less than or equal to 20 cm;
- exit occupied only at distance greater than 24 cm.

The gap provides hysteresis. A candidate state must appear in several consecutive filtered cycles before it becomes stable. A stationary object continuously measures below the occupied threshold, so it remains occupied; no motion inference is used.

The stable state drives the LEDs immediately:

- occupied: red on, green off;
- available: red off, green on.

At startup, LEDs remain in a deliberate unknown/safe indication until a valid stable reading is established rather than implying availability.

### Networking and updates

Wi-Fi connection attempts and reconnection are non-destructive to the last known occupancy state. The ESP32 sends a slot update when the stable state changes and sends a periodic heartbeat even if the state is unchanged. A failed request remains pending and is retried with bounded timing; it does not overwrite local occupancy logic.

Each request contains only:

```json
{
  "slot_id": 1,
  "status": "occupied",
  "distance_cm": 12.4
}
```

Serial Monitor output covers Wi-Fi state, each sensor's filtered distance or timeout, each slot's stable/candidate state, HTTP status, and cloud success/failure. Repeated status logs remain understandable without flooding the cloud endpoint.

## Supabase Design

`public.parking_slots` contains exactly the required fields: `id`, `slot_name`, `status`, `distance_cm`, and `last_updated`. Status is constrained to `available` or `occupied`, slot IDs are restricted by endpoint validation to 1 and 2, and distance is nullable for invalid/unavailable measurements.

RLS is enabled. The `anon` role receives SELECT permission and a SELECT policy only. UPDATE, INSERT, and DELETE are not granted to public browser roles. Explicit table grants ensure the table remains readable through the Data API under current Supabase exposure rules.

A database trigger sets `last_updated` on every row update, making the server authoritative for freshness. The Edge Function is configured as a non-user-JWT endpoint because the ESP32 authenticates with the device token; its code performs the token check before creating or using a privileged database client. The function accepts POST only, limits body size through normal JSON parsing constraints, rejects malformed JSON, and validates:

- `slot_id` is integer 1 or 2;
- `status` is exactly `available` or `occupied`;
- `distance_cm` is null or a finite number in the sensor's plausible range;
- no request is processed without an exact device-token match.

Errors return JSON with suitable 4xx/5xx status codes without leaking configured secrets. CORS is unnecessary because the browser does not call this function.

## Dashboard Design

The existing ParkSYS visual identity and responsive layout remain. Production behavior contains no mock parking rows. Public Supabase configuration is isolated from dashboard logic so the supplied project URL and publishable key can be configured without privileged credentials.

The page polls `parking_slots` approximately every three seconds and validates the returned two-row dataset before replacing the displayed state. Successful data renders:

- total bays;
- available count;
- occupied count;
- Slot 01 and Slot 02 status, distance, and last-updated time.

Green represents available and red represents occupied.

The browser preserves the last successfully validated snapshot in memory when a later request fails. It never substitutes mock rows or assumes unavailable data means available parking. System state is derived independently from occupancy:

- `SYSTEM ONLINE`: the latest request succeeded and the newest sensor update is within the configured freshness window;
- `STALE SENSOR DATA`: the database is reachable, but one or more slot timestamps exceed the freshness window;
- `CONNECTION ISSUE`: the latest database request failed or returned invalid data.

The UI shows per-slot freshness where useful and a clear global warning. On first-load failure, counts and slots render as unknown rather than available.

## Testing Strategy

Dashboard state derivation is placed in a small JavaScript module with automated tests covering counts, ordered two-slot normalization, invalid status rejection, stale timestamps, connection errors, first-load unknown state, and last-known snapshot preservation. DOM behavior is smoke-tested against the static page where the available local tooling permits.

The Edge Function separates payload/authentication validation from its database side effect. Tests cover method rejection, missing/wrong token, malformed fields, accepted payloads, and database-error responses without requiring production credentials.

Repository checks scan for committed credential patterns, verify `secrets.h` is ignored, and confirm the browser has no service-role or device secret. Firmware is compiled for an ESP32 target if a compatible toolchain is available; otherwise its unavailable compile verification is reported precisely and the Arduino IDE compile/upload remains a manual step.

The manual acceptance test follows all four occupancy sequences: both available, Slot 1 stationary occupied, both occupied, Slot 2 only occupied, then both available. It verifies sensor readings, LEDs, Edge Function responses, database rows and timestamps, website cards and counts, stationary occupancy, and stale/offline warnings.

## Deployment and Operations

Kirk will apply the SQL, set Supabase function secrets, deploy the function with the documented authentication configuration, copy and fill the firmware secrets file, confirm voltage dividers and all GPIO wiring, compile/upload the sketch, calibrate thresholds, and deploy the static files to Vercel. The README will include exact commands and dashboard locations plus troubleshooting for timeouts, cross-talk, Wi-Fi, authorization failures, stale data, and mismatched LED behavior.

The repository implementation does not change the live Supabase project, production Vercel deployment, or physical ESP32 automatically because the required accounts, secrets, and hardware are outside the checked-out repository.
