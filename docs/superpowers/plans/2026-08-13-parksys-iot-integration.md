# ParkSYS IoT Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a secure, testable two-space ESP32-to-Supabase-to-dashboard integration that detects stationary occupancy and fails safely when sensing or networking is unavailable.

**Architecture:** The ESP32 derives debounced occupancy from sequential HC-SR04 readings, drives four LEDs, and sends transitions plus heartbeats to a token-protected Supabase Edge Function. Supabase owns row timestamps and exposes read-only rows to a static dashboard, which polls, validates, preserves its last good snapshot, and reports online, stale, or disconnected state.

**Tech Stack:** Static HTML/CSS/ES modules, Node.js built-in test runner, ESP32 Arduino C++, host-side C++ tests, Supabase Postgres/RLS, Supabase Edge Functions (Deno/TypeScript), Vercel static hosting.

## Global Constraints

- Preserve the existing modern commercial ParkSYS design and its desktop, tablet, mobile, and small-phone layouts.
- One ESP32 controls exactly two parking spaces.
- Slot 1 pins: TRIG 18, ECHO 19, red LED 25, green LED 26.
- Slot 2 pins: TRIG 22, ECHO 23, red LED 32, green LED 33.
- Each 5 V HC-SR04 ECHO line requires its own voltage divider or level shifter before the ESP32 GPIO.
- Trigger sensors sequentially; never trigger them simultaneously.
- Initial occupancy enter threshold is 20 cm and exit threshold is 24 cm.
- A timeout or network failure must never be converted into an available state.
- Browser access is read-only and contains no service-role, secret, Wi-Fi, or device credential.
- Real firmware secrets live only in ignored `firmware/secrets.h`.
- The service-role key lives only in Supabase-managed Edge Function secrets.
- Do not claim the physical hardware path is verified by repository tests.

---

## File Structure

- `index.html`: existing responsive presentation and DOM integration only.
- `dashboard.js`: polling, snapshot retention, system-state derivation, and DOM rendering.
- `lib/parking-state.js`: pure row validation, counting, freshness, and view-model functions.
- `config.js`: committed public Supabase URL/publishable-key configuration with an explicit placeholder.
- `tests/parking-state.test.js`: Node tests for dashboard state behavior.
- `package.json`: zero-dependency test scripts using Node's built-in runner.
- `supabase.sql`: idempotent schema, grants, RLS, timestamp trigger, and seed rows.
- `supabase/config.toml`: local/deploy setting that disables JWT verification only for the token-authenticated device function.
- `supabase/functions/device-update/validation.ts`: pure request/auth/payload validation.
- `supabase/functions/device-update/index.ts`: HTTP handler and privileged database update.
- `supabase/functions/device-update/validation_test.ts`: Deno tests for validation behavior.
- `firmware/occupancy_logic.h`: platform-neutral hysteresis and consecutive-reading state machine.
- `firmware/parksys_esp32.ino`: hardware sampling, LEDs, networking, retry, and heartbeat orchestration.
- `firmware/secrets.example.h`: committed secret-name template.
- `.gitignore`: excludes the real firmware secret file and generated artifacts.
- `tests/occupancy_logic_test.cpp`: host-side tests for stationary occupancy, hysteresis, debounce, and invalid readings.
- `tests/repository-security.test.js`: repository assertions preventing common credential/configuration regressions.
- `README.md`: complete setup, testing, calibration, deployment, acceptance, and troubleshooting guide.

---

### Task 1: Pure Dashboard State Model

**Files:**
- Create: `package.json`
- Create: `lib/parking-state.js`
- Create: `tests/parking-state.test.js`

**Interfaces:**
- Produces: `normalizeSlots(rows)` returning two validated rows ordered by ID or throwing `ParkingDataError`.
- Produces: `deriveParkingView(slots, nowMs, staleAfterMs)` returning counts, newest timestamp, stale slot IDs, and `online`/`stale` system state.
- Produces: `resolveDashboardState(previousSnapshot, result, nowMs, staleAfterMs)` preserving the last valid snapshot on connection/validation failure and returning `connection`, `online`, or `stale`.

- [ ] **Step 1: Add failing normalization and counting tests**

```js
import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSlots, deriveParkingView } from "../lib/parking-state.js";

test("normalizes exactly Slots 1 and 2 in id order", () => {
  const rows = [
    { id: 2, slot_name: "Slot 2", status: "available", distance_cm: 80, last_updated: "2026-08-13T00:00:00Z" },
    { id: 1, slot_name: "Slot 1", status: "occupied", distance_cm: 12, last_updated: "2026-08-13T00:00:00Z" }
  ];
  assert.deepEqual(normalizeSlots(rows).map((slot) => slot.id), [1, 2]);
});

test("derives occupancy counts without treating unknown data as available", () => {
  const slots = normalizeSlots([
    { id: 1, slot_name: "Slot 1", status: "occupied", distance_cm: 12, last_updated: "2026-08-13T00:00:00Z" },
    { id: 2, slot_name: "Slot 2", status: "available", distance_cm: 80, last_updated: "2026-08-13T00:00:00Z" }
  ]);
  const view = deriveParkingView(slots, Date.parse("2026-08-13T00:00:05Z"), 120000);
  assert.deepEqual({ total: view.total, available: view.available, occupied: view.occupied }, { total: 2, available: 1, occupied: 1 });
});
```

- [ ] **Step 2: Run the tests and verify RED**

Run: `node --test tests/parking-state.test.js`

Expected: FAIL because `lib/parking-state.js` does not exist.

- [ ] **Step 3: Implement strict slot normalization and view derivation**

Implement `ParkingDataError`, exact ID/status validation, finite nullable distances, valid timestamps, deterministic ordering, counts, and stale-slot calculation. Reject missing, duplicate, extra, or malformed rows.

- [ ] **Step 4: Add failing tests for invalid rows, stale data, and snapshot retention**

Add individual tests proving invalid statuses are rejected, one old slot makes the system stale, a failed request retains the previous snapshot, and a first-load failure yields a connection state with `snapshot: null`.

- [ ] **Step 5: Run the expanded tests and verify RED**

Run: `node --test tests/parking-state.test.js`

Expected: FAIL because `resolveDashboardState` and/or required validation behavior is missing.

- [ ] **Step 6: Implement the minimal state resolver**

Accept result objects shaped as `{ ok: true, rows }` or `{ ok: false, error }`; normalize only successful rows; on any failure return the prior snapshot unchanged with `systemState: "connection"`.

- [ ] **Step 7: Run the dashboard model tests and verify GREEN**

Run: `node --test tests/parking-state.test.js`

Expected: all tests pass with zero warnings.

- [ ] **Step 8: Commit the dashboard model**

```bash
git add package.json lib/parking-state.js tests/parking-state.test.js
git commit -m "test: define ParkSYS dashboard state model"
```

### Task 2: Production Dashboard Integration

**Files:**
- Create: `config.js`
- Create: `dashboard.js`
- Modify: `index.html`
- Modify: `tests/parking-state.test.js`

**Interfaces:**
- Consumes: Task 1 state-model exports.
- Produces: `fetchParkingRows(fetchImpl, config)` returning `{ ok, rows|error }`.
- Produces: browser polling every 3,000 ms and stale threshold of 120,000 ms.

- [ ] **Step 1: Add a failing fetch-adapter test**

Test a successful REST response, a non-2xx response, and a missing public configuration using a minimal injected `fetchImpl`. Assert no fetch occurs when configuration is incomplete.

- [ ] **Step 2: Run the tests and verify RED**

Run: `node --test tests/parking-state.test.js`

Expected: FAIL because `fetchParkingRows` does not exist.

- [ ] **Step 3: Implement `dashboard.js` with an import-safe fetch adapter**

Use the Supabase REST URL `/rest/v1/parking_slots?select=id,slot_name,status,distance_cm,last_updated&order=id.asc`, public `apikey` and bearer headers, and result objects rather than throwing into rendering code.

- [ ] **Step 4: Replace mock inline behavior in `index.html`**

Retain the visual layout, remove `MOCK_SLOTS`, load `config.js` followed by the module, initialize cards and counts as unknown, and add CSS classes/copy for green online, amber stale, and red connection states. Render Slot 01/02 status, distance, and timestamp without unsafe HTML insertion.

- [ ] **Step 5: Configure only public browser values**

Set `SUPABASE_URL` to `https://yukdgdvremgwkcomvrsf.supabase.co` and leave an unmistakable publishable-key placeholder in `config.js`. Missing configuration must display `CONNECTION ISSUE`, never demo data.

- [ ] **Step 6: Run tests and static checks**

Run: `npm test`

Run: `rg -n "MOCK_SLOTS|Demo mode|Preview data|service_role|DEVICE_TOKEN|WIFI_PASSWORD" index.html dashboard.js config.js`

Expected: tests pass; search finds no mock/demo or private credential references, with any safe explanatory `service_role` text reviewed manually.

- [ ] **Step 7: Commit the dashboard integration**

```bash
git add index.html config.js dashboard.js tests/parking-state.test.js
git commit -m "feat: connect dashboard to live parking data"
```

### Task 3: Protected Supabase Write Path

**Files:**
- Modify: `supabase.sql`
- Create: `supabase/config.toml`
- Create: `supabase/functions/device-update/validation.ts`
- Create: `supabase/functions/device-update/index.ts`
- Create: `supabase/functions/device-update/validation_test.ts`

**Interfaces:**
- Produces: `validateDeviceRequest(method, token, expectedToken, body)` returning a typed update or a typed HTTP error.
- Produces: POST `/functions/v1/device-update`, authenticated by `x-device-token` and carrying `{ slot_id, status, distance_cm }`.
- Updates: `parking_slots` row by exact ID; database trigger sets `last_updated`.

- [ ] **Step 1: Write failing Edge Function validation tests**

Cover POST acceptance; GET rejection; absent, wrong, and empty configured tokens; malformed JSON shape; IDs outside 1/2; invalid status; NaN/string/out-of-range distance; and valid nullable distance.

- [ ] **Step 2: Run tests and verify RED**

Run: `deno test supabase/functions/device-update/validation_test.ts`

Expected: FAIL because `validation.ts` does not exist. If Deno is unavailable, record that limitation and use `npx supabase functions serve`/the documented Supabase workflow during final verification.

- [ ] **Step 3: Implement validation without database access**

Use constant-time-compatible string comparison where available, exact object-field validation, slot IDs 1/2, exact lowercase statuses, and nullable finite distances from 2 through 400 cm. Return generic authentication errors.

- [ ] **Step 4: Run validation tests and verify GREEN**

Run: `deno test supabase/functions/device-update/validation_test.ts`

Expected: all validation tests pass.

- [ ] **Step 5: Implement the HTTP/database handler**

Read `DEVICE_TOKEN`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` only from `Deno.env`; validate before constructing the privileged Supabase client; update exactly one row; request the updated ID so a missing row is detectable; return JSON and 2xx/4xx/5xx codes without secret details.

- [ ] **Step 6: Harden the idempotent SQL**

Keep the required table and seeds, enable RLS, revoke mutation privileges from `anon` and `authenticated`, grant SELECT to `anon`, recreate the anonymous SELECT policy, add a `BEFORE UPDATE` trigger for `last_updated`, and explicitly grant Data API schema/table access required for public reads. Do not create any public `SECURITY DEFINER` function.

- [ ] **Step 7: Configure function authentication**

In `supabase/config.toml`, set `[functions.device-update] verify_jwt = false` because the ESP32 uses the independently checked device token. Document that this function must never omit its in-code token validation.

- [ ] **Step 8: Run available function/static verification**

Run: `deno test supabase/functions/device-update/validation_test.ts`

Run: `rg -n "service_role|SUPABASE_SERVICE_ROLE_KEY|DEVICE_TOKEN" supabase` and verify all hits are environment-variable reads or documentation, never literal secrets.

- [ ] **Step 9: Commit the protected write path**

```bash
git add supabase.sql supabase/config.toml supabase/functions/device-update
git commit -m "feat: add authenticated device update endpoint"
```

### Task 4: Tested Occupancy State Machine

**Files:**
- Create: `firmware/occupancy_logic.h`
- Create: `tests/occupancy_logic_test.cpp`

**Interfaces:**
- Produces: `OccupancyTracker` configured with enter threshold 20 cm, exit threshold 24 cm, and required consecutive readings.
- Produces: update result distinguishing `changed`, `stable occupied/available/unknown`, and invalid measurements.

- [ ] **Step 1: Write the failing host-side occupancy tests**

Test that several readings at 80 cm establish available; several at 12 cm establish occupied; unlimited repeated 12 cm readings remain occupied; values from 20-24 cm retain the prior state; several values above 24 cm become available; and invalid samples do not change the stable state.

- [ ] **Step 2: Compile and verify RED**

Run: `c++ -std=c++17 -Wall -Wextra -pedantic tests/occupancy_logic_test.cpp -o /tmp/parksys-occupancy-test`

Expected: compilation fails because `occupancy_logic.h` does not exist.

- [ ] **Step 3: Implement the minimal header-only state machine**

Use an explicit unknown initial state, a candidate state/count, separate enter/exit comparisons, and a validity flag. Invalid measurements clear no stable state and create no false transition.

- [ ] **Step 4: Compile and verify GREEN**

Run: `c++ -std=c++17 -Wall -Wextra -pedantic tests/occupancy_logic_test.cpp -o /tmp/parksys-occupancy-test && /tmp/parksys-occupancy-test`

Expected: exit 0 and all named cases report pass.

- [ ] **Step 5: Commit the occupancy model**

```bash
git add firmware/occupancy_logic.h tests/occupancy_logic_test.cpp
git commit -m "test: define debounced parking occupancy logic"
```

### Task 5: ESP32 Hardware and Cloud Orchestration

**Files:**
- Modify: `firmware/parksys_esp32.ino`
- Create: `firmware/secrets.example.h`
- Create or Modify: `.gitignore`
- Create: `tests/repository-security.test.js`
- Modify: `package.json`

**Interfaces:**
- Consumes: Task 3 Edge Function POST contract and Task 4 `OccupancyTracker`.
- Produces: sequential median-filtered measurement, LEDs, Wi-Fi reconnect, transition updates, 60-second heartbeat, and failed-update retry.

- [ ] **Step 1: Write failing repository security/configuration tests**

Assert `.gitignore` contains `firmware/secrets.h`; the sketch includes `secrets.h`; the example defines only placeholders; confirmed GPIO values appear once in the appropriate configuration; the old direct `/rest/v1/parking_slots` update path is absent; and tracked files contain no obvious real Wi-Fi password, service-role key, JWT, or device token.

- [ ] **Step 2: Run security tests and verify RED**

Run: `node --test tests/repository-security.test.js`

Expected: FAIL because the ignored secrets approach and protected function call are not implemented.

- [ ] **Step 3: Add the ignored secrets template**

Create `secrets.example.h` with placeholder constants for Wi-Fi SSID/password, function URL, Supabase publishable key if required by the gateway, and device token. Ignore only `firmware/secrets.h`, not the example.

- [ ] **Step 4: Rewrite firmware orchestration**

Configure pins exactly as approved. Measure one sensor's sample group, wait, then measure the other. Use median filtering of valid 2-400 cm samples and report invalid groups. Feed only valid groups to each tracker. Drive LEDs from stable states, retain state through timeouts, connect/reconnect Wi-Fi, POST JSON to the Edge Function with required headers, treat any 2xx response as success, retry failed pending updates, and heartbeat each stable slot every 60 seconds.

- [ ] **Step 5: Add complete Serial logging**

Log Wi-Fi connection and IP, Sensor 1 and Sensor 2 filtered distance/timeout, Slot 1 and Slot 2 state/candidate information, HTTP response codes, and update success/failure without logging any secret.

- [ ] **Step 6: Run security and occupancy tests**

Run: `npm test`

Run: `c++ -std=c++17 -Wall -Wextra -pedantic tests/occupancy_logic_test.cpp -o /tmp/parksys-occupancy-test && /tmp/parksys-occupancy-test`

Expected: all tests pass.

- [ ] **Step 7: Compile for ESP32 when tooling is available**

Discover: `arduino-cli version` and `arduino-cli core list`.

If the ESP32 core is installed, create a temporary placeholder `secrets.h`, compile for the documented ESP32 board FQBN, then delete the temporary secret file. If unavailable, report the compile as not run and retain the exact Arduino IDE compile steps in README.

- [ ] **Step 8: Commit firmware integration**

```bash
git add .gitignore package.json firmware/parksys_esp32.ino firmware/secrets.example.h tests/repository-security.test.js
git commit -m "feat: integrate two-bay ESP32 sensing and cloud updates"
```

### Task 6: Operator Documentation and End-to-End Verification

**Files:**
- Modify: `README.md`
- Modify: `config.js` only if final public configuration wording needs correction.

**Interfaces:**
- Documents all manual Supabase, Vercel, Arduino IDE, and wiring actions.
- Produces the exact acceptance sequence requested by the user.

- [ ] **Step 1: Expand README against the 18 required topics**

Document architecture; both sensor wirings; voltage-divider warning; exact GPIO and LED assignments; ignored Wi-Fi/device secrets; Supabase project/public config; schema and RLS; Edge Function device authentication and deployment; update/heartbeat flow; polling and stale handling; calibration; separate Slot 1, Slot 2, simultaneous, stationary, offline, and recovery tests; Vercel deployment; troubleshooting; and secret rotation.

- [ ] **Step 2: Add exact manual commands and expected results**

Include SQL Editor application, `supabase secrets set`, `supabase functions deploy device-update --no-verify-jwt`, a safe `curl` smoke test using shell variables, creation of `firmware/secrets.h`, Arduino ESP32 board/library requirements, Serial Monitor baud 115200, and production URL checks. Clearly mark placeholders and prohibit committing filled secrets.

- [ ] **Step 3: Verify every requested scenario and limitation is documented**

Use `rg` searches for each required topic and manually compare README to the original 18-item list and five-state acceptance sequence. State explicitly that physical behavior still requires Kirk's hardware test.

- [ ] **Step 4: Run the full fresh verification suite**

Run: `npm test`

Run: `c++ -std=c++17 -Wall -Wextra -pedantic tests/occupancy_logic_test.cpp -o /tmp/parksys-occupancy-test && /tmp/parksys-occupancy-test`

Run Edge Function tests if Deno is available.

Run firmware compilation if Arduino CLI and the ESP32 core are available.

Run: `git diff --check`

Run credential-pattern scans over all tracked files and inspect every hit.

- [ ] **Step 5: Serve and inspect the dashboard**

Start a local static server, load the page at desktop and narrow mobile widths, verify no console errors, verify first-load configuration failure does not show available spaces, and inject controlled REST fixtures to verify online/stale/connection rendering while preserving the existing design.

- [ ] **Step 6: Commit documentation**

```bash
git add README.md config.js
git commit -m "docs: add ParkSYS deployment and hardware runbook"
```

- [ ] **Step 7: Review final repository state**

Run: `git status --short --branch`

Run: `git log --oneline --decorate -8`

Confirm only intentional commits exist, the working tree is clean, the configured remote is `https://github.com/thekirx/ParkSys`, and no secret file is tracked.

- [ ] **Step 8: Push authorized commits**

After loading and following the `github:yeet` publishing workflow, push the verified branch to its configured GitHub remote. Do not force-push. Report whether Vercel auto-deployment began; do not claim production is updated without checking the live site.
