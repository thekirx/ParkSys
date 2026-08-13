# ParkSYS Single-Slot Conversion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert every ParkSYS runtime layer from two parking spaces to exactly Slot 1 without weakening the secured cloud architecture or failure-safe dashboard behavior.

**Architecture:** The browser filters and validates only `parking_slots.id = 1`; the one-sensor ESP32 sends only ID 1 through the existing token-protected Edge Function; the endpoint rejects all other IDs. SQL seeds one row and removes legacy row 2 while preserving RLS, grants, and timestamps.

**Tech Stack:** Static HTML/CSS/ES modules, Node test runner, ESP32 Arduino C++, host C++ tests, Supabase Postgres/RLS, Deno Edge Function, Vercel.

## Global Constraints

- Preserve the Supabase device-update endpoint, RLS, service-role isolation, device-token authentication, TLS, `config.js`, stale-data handling, last-known snapshot, and Vercel-compatible static architecture.
- Slot 1 is the only slot: TRIG 18, ECHO 19 through a voltage divider, red 25, green 26.
- The dashboard must query `id=eq.1` and never count legacy row 2.
- The endpoint must accept only integer slot ID 1.
- Stationary occupancy, filtering, 20/24 cm hysteresis, three-reading debounce, timeouts, retries, and heartbeats remain.
- No real credentials may be committed.
- Do not claim physical hardware verification.

---

### Task 1: Single-Slot Dashboard Model and Query

**Files:**
- Modify: `tests/parking-state.test.js`
- Modify: `lib/parking-state.js`
- Modify: `dashboard.js`
- Modify: `index.html`

**Interfaces:**
- `normalizeSlots(rows)` accepts exactly one valid row with ID 1.
- `fetchParkingRows(fetchImpl, config)` requests `id=eq.1`.
- Unknown rendering creates one Slot 01 card.

- [ ] Write tests where available returns `{total:1, available:1, occupied:0}`, occupied returns `{total:1, available:0, occupied:1}`, row 2 is rejected, and the request URL contains `id=eq.1`.
- [ ] Run `node --test tests/parking-state.test.js` and confirm failures arise from two-slot behavior.
- [ ] Change normalization, request filtering, unknown rendering, and `.slots` CSS to a centered one-card desktop layout.
- [ ] Run the tests and confirm they pass.

### Task 2: Single-Slot Device Endpoint and Database

**Files:**
- Modify: `supabase/functions/device-update/validation_test.ts`
- Modify: `supabase/functions/device-update/validation.ts`
- Modify: `supabase.sql`

**Interfaces:**
- `validateDeviceRequest` accepts only `slot_id: 1`.
- Fresh SQL inserts only ID 1 and existing SQL removes ID 2.

- [ ] Change the Deno test so ID 1 succeeds and ID 2/3 fail.
- [ ] Run `npx --yes deno test supabase/functions/device-update/validation_test.ts` and confirm ID 2 currently fails the new expectation.
- [ ] Restrict validation to ID 1; seed one row; add `delete from public.parking_slots where id = 2;`; retain grants, RLS, and trigger.
- [ ] Run Deno tests and type checking.

### Task 3: Single-Sensor Firmware

**Files:**
- Modify: `tests/repository-security.test.js`
- Modify: `firmware/parksys_esp32.ino`
- Retain: `firmware/occupancy_logic.h`
- Retain: `tests/occupancy_logic_test.cpp`

**Interfaces:**
- One `SlotRuntime` for ID 1 and GPIO 18/19/25/26.
- Existing Edge Function request format remains.

- [ ] Change repository tests to require the four Slot 1 pins and reject Sensor 2/Slot 2 pins, identifiers, and `slot_id: 2`.
- [ ] Run the security tests and confirm they fail on the current second-slot code.
- [ ] Remove all second-slot constants/runtime/setup/loop scheduling while preserving sensing, LEDs, connectivity, retry, heartbeat, TLS, and logs.
- [ ] Run JavaScript security tests and the host C++ occupancy test.

### Task 4: One-Slot Runbook, Responsive QA, and Publication

**Files:**
- Rewrite: `README.md`
- Commit all changed production/test/documentation files.

**Interfaces:**
- README gives only the post-PR manual actions for one-slot hardware and deployment.

- [ ] Rewrite architecture, wiring, Supabase cleanup/deployment, firmware setup, Empty Test A, stationary Car Test B, stale/offline recovery, Vercel, and troubleshooting for one slot.
- [ ] Search tracked runtime/docs for remaining Slot 2, Sensor 2, GPIO 22/23/32/33, and two-slot assumptions; retain only explicit migration/rejection statements.
- [ ] Run `npm test`, host C++ tests, Deno tests/check, credential scans, and `git diff --check`.
- [ ] Serve locally and verify 1280 px and 320 px layouts: one card, no overflow, no console error, and failure does not show available.
- [ ] Commit intentionally, push `feat/single-slot-parking`, and create a draft PR against `main` using the authorized GitHub publishing workflow.
