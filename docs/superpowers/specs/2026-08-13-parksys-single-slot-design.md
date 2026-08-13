# ParkSYS Single-Slot Conversion Design

## Objective

Convert ParkSYS from two parking bays to one physical and logical bay while preserving the secured Supabase Edge Function architecture, read-only browser RLS, heartbeat freshness, last-known-state behavior, public configuration, static Vercel deployment, and existing visual identity.

## Architecture

```text
HC-SR04
   |
   v
ESP32 + Slot 1 red/green LEDs
   |
   v
token-protected Supabase device-update Edge Function
   |
   v
public.parking_slots row ID 1
   |
   v
read-only ParkSYS website
```

Slot 1 is the only accepted, queried, displayed, counted, sensed, documented, and updated parking space. Legacy Slot 2 data cannot influence the dashboard or device endpoint.

## Website and State Model

The public REST request filters with `id=eq.1` and selects the existing required fields. The state model accepts exactly one row whose integer ID is 1, validates its status, nullable finite distance, name, and timestamp, and derives totals from that row only.

Successful available data renders Total 1, Available 1, Occupied 0, and a green Slot 01 card. Successful occupied data renders Total 1, Available 0, Occupied 1, and a red Slot 01 card. First-load failures render unknown counts and one unknown Slot 01 card. Later failures preserve the last validated snapshot. The existing two-minute heartbeat freshness threshold, connection warning, stale warning, polling interval, public configuration, and safe DOM construction remain.

The slot container uses an intentional centered single-bay desktop layout with an appropriate maximum width. Tablet, mobile, and small-phone breakpoints continue to fit the viewport without clipping or horizontal scrolling.

## Firmware

The sketch contains one runtime slot and only these hardware assignments:

| Function | GPIO |
| --- | ---: |
| HC-SR04 TRIG | 18 |
| HC-SR04 ECHO through voltage divider | 19 |
| Red LED | 25 |
| Green LED | 26 |

The existing median sampling, plausible range validation, 20 cm enter threshold, 24 cm exit threshold, three-consistent-reading debounce, invalid-reading state retention, LED behavior, Wi-Fi reconnection, TLS certificate validation, transition upload, failed-update retry, 60-second heartbeat, and Serial logging remain. There is no Sensor 2 scheduling, state, GPIO, or update path. Every cloud payload uses `slot_id: 1`. A stationary target remains occupied because the state is based on repeated distance occupancy, not motion.

## Supabase and Security

The schema, server timestamp trigger, explicit grants, enabled RLS, anonymous SELECT-only policy, Edge Function secret handling, constant-work token comparison, strict payload validation, and service-role isolation remain unchanged.

Fresh SQL seeds only `(1, 'Slot 1', 'available', null)`. The idempotent setup also executes `delete from public.parking_slots where id = 2;` to safely remove the known legacy row from an existing project. The device endpoint accepts integer slot ID 1 only; ID 2 and every other value return HTTP 400 before privileged database access.

## Documentation and Verification

README describes one sensor, two LEDs, row ID 1, the preserved secure architecture, public browser configuration, Supabase migration/deployment, Arduino upload, calibration, empty-bay acceptance, stationary-car acceptance, network/stale recovery, Vercel deployment, and troubleshooting. It contains no Slot 2 wiring or test instructions.

Automated verification covers:

- exact single-row normalization and counters for available/occupied;
- explicit REST filtering to ID 1;
- first-load unknown and last-known-state retention;
- stale row handling;
- Edge Function acceptance of ID 1 and rejection of ID 2/other IDs;
- firmware absence of Sensor 2 and second-slot GPIO identifiers;
- host occupancy behavior, including a long stationary occupied sequence;
- credential hygiene and ignored secrets;
- Edge Function type checking and validation tests;
- desktop and 320 px visual layout, unknown/error behavior, console health, and horizontal overflow.

Physical wiring, firmware compilation for the exact board, live Supabase migration/function deployment, real Wi-Fi/device authentication, sensor calibration, and production data flow remain manual checks because they require Kirk's accounts, secrets, and hardware.
