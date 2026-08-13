# ParkSYS

Responsive ESP32 smart-parking dashboard for desktop and mobile.

## Architecture

```text
HC-SR04 sensors -> ESP32 -> Wi-Fi/HTTPS -> Supabase -> ParkSYS website
                         -> local red/green LEDs
```

The website never connects directly to the ESP32. The ESP32 publishes parking state to Supabase; the public website reads Supabase.

## Files

- `index.html` - responsive commercial dashboard
- `supabase.sql` - parking table and read-only public RLS policy
- `firmware/parksys_esp32.ino` - two-slot ESP32 reference firmware

## Supabase setup

Run `supabase.sql` in the Supabase SQL Editor. It creates `parking_slots` with `id`, `slot_name`, `status`, `distance_cm`, and `last_updated`.

In `index.html`, set:

```js
const SUPABASE_URL = "https://YOUR_PROJECT.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "YOUR_PUBLISHABLE_KEY";
```

The page polls `parking_slots` every 3 seconds and automatically recalculates total, available and occupied spaces.

**Never put a `service_role` key in browser code or a public repository.** Keep RLS enabled. The included SQL gives anonymous visitors SELECT access only.

## ESP32 connection

For each bay, the HC-SR04 measures distance. The ESP32 averages multiple readings, decides whether the bay is occupied, controls the local LEDs, and sends an update when occupancy changes.

```text
distance <= threshold -> OCCUPIED -> red ON / green OFF
distance > threshold  -> AVAILABLE -> red OFF / green ON
```

For a 5 V HC-SR04, do not connect ECHO directly to a 3.3 V ESP32 GPIO. Use an appropriate voltage divider or level shifter.

Open `firmware/parksys_esp32.ino` and configure the Wi-Fi credentials, Supabase endpoint/credential, final GPIO pins, and `OCCUPIED_DISTANCE_CM`.

Do not commit real Wi-Fi passwords or privileged API secrets.

### Device writes

The public dashboard only needs read access. The ESP32 needs a protected write path. For a stronger deployment, put device writes behind a Supabase Edge Function/API endpoint and keep privileged credentials server-side. Give the device only the minimum permission necessary to update parking rows.

## Responsive UI

The dashboard includes desktop, tablet, mobile, and small-phone breakpoints. Parking cards stack vertically on narrow screens while desktop uses a two-column bay layout.

## Deployment

This is a static site, so it can be hosted on GitHub Pages, Vercel, Netlify, or any static host. For GitHub Pages, deploy the repository root from `main`.

## End-to-end flow

1. Vehicle enters a parking bay.
2. HC-SR04 measures a distance below the configured threshold.
3. ESP32 marks that slot occupied and turns its red LED on.
4. ESP32 sends the changed state to Supabase.
5. The website reads the new row.
6. The slot becomes red/occupied and the available count decreases.
7. When the vehicle leaves, the same flow changes the slot back to available.
