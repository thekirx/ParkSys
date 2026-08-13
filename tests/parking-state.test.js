import test from "node:test";
import assert from "node:assert/strict";
import {
  ParkingDataError,
  deriveParkingView,
  normalizeSlots,
  resolveDashboardState
} from "../lib/parking-state.js";
import { fetchParkingRows } from "../dashboard.js";

const NOW = Date.parse("2026-08-13T00:01:00Z");
const freshRows = () => [
  { id: 1, slot_name: "Slot 1", status: "occupied", distance_cm: 12, last_updated: "2026-08-13T00:00:30Z" }
];

test("normalizes exactly Slot 1", () => {
  assert.deepEqual(normalizeSlots(freshRows()).map((slot) => slot.id), [1]);
});

test("derives occupied single-slot counts", () => {
  const view = deriveParkingView(normalizeSlots(freshRows()), NOW, 120000);
  assert.deepEqual(
    { total: view.total, available: view.available, occupied: view.occupied },
    { total: 1, available: 0, occupied: 1 }
  );
  assert.equal(view.systemState, "online");
});

test("derives available single-slot counts", () => {
  const view = deriveParkingView(normalizeSlots([{ ...freshRows()[0], status: "available", distance_cm: 80 }]), NOW, 120000);
  assert.deepEqual({ total: view.total, available: view.available, occupied: view.occupied }, { total: 1, available: 1, occupied: 0 });
});

test("rejects invalid, missing, legacy, and extra slots", () => {
  assert.throws(() => normalizeSlots([{ ...freshRows()[0], status: "free" }]), ParkingDataError);
  assert.throws(() => normalizeSlots([]), ParkingDataError);
  assert.throws(() => normalizeSlots([{ ...freshRows()[0], id: 2 }]), ParkingDataError);
  assert.throws(() => normalizeSlots([...freshRows(), { ...freshRows()[0], id: 2 }]), ParkingDataError);
});

test("rejects invalid timestamps and distances", () => {
  assert.throws(() => normalizeSlots([{ ...freshRows()[0], last_updated: "bad" }]), ParkingDataError);
  assert.throws(() => normalizeSlots([{ ...freshRows()[0], distance_cm: "80" }]), ParkingDataError);
});

test("an old Slot 1 heartbeat makes sensor data stale", () => {
  const rows = freshRows();
  rows[0].last_updated = "2026-08-12T23:00:00Z";
  const view = deriveParkingView(normalizeSlots(rows), NOW, 120000);
  assert.equal(view.systemState, "stale");
  assert.deepEqual(view.staleSlotIds, [1]);
});

test("connection failure retains the previous valid snapshot", () => {
  const prior = resolveDashboardState(null, { ok: true, rows: freshRows() }, NOW, 120000);
  const failed = resolveDashboardState(prior.snapshot, { ok: false, error: "offline" }, NOW, 120000);
  assert.equal(failed.systemState, "connection");
  assert.equal(failed.snapshot, prior.snapshot);
});

test("first-load failure has no snapshot", () => {
  const failed = resolveDashboardState(null, { ok: false, error: "offline" }, NOW, 120000);
  assert.equal(failed.systemState, "connection");
  assert.equal(failed.snapshot, null);
});

test("fetch adapter retrieves ordered public rows", async () => {
  let requestedUrl = "";
  const result = await fetchParkingRows(async (url, options) => {
    requestedUrl = url;
    assert.equal(options.headers.apikey, "public-key");
    return { ok: true, json: async () => freshRows() };
  }, { url: "https://example.supabase.co", publishableKey: "public-key" });
  assert.equal(result.ok, true);
  assert.match(requestedUrl, /parking_slots/);
  assert.match(requestedUrl, /id=eq\.1/);
});

test("fetch adapter reports HTTP and configuration failures", async () => {
  const http = await fetchParkingRows(async () => ({ ok: false, status: 503 }), { url: "https://example.supabase.co", publishableKey: "public-key" });
  assert.deepEqual(http, { ok: false, error: "Database request failed (503)" });
  let called = false;
  const missing = await fetchParkingRows(async () => { called = true; }, { url: "", publishableKey: "" });
  assert.equal(called, false);
  assert.equal(missing.ok, false);
});
