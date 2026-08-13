import { resolveDashboardState } from "./lib/parking-state.js";

const POLL_MS = 3000;
const STALE_AFTER_MS = 120000;

export async function fetchParkingRows(fetchImpl, config) {
  if (!config?.url || !config?.publishableKey || config.publishableKey.includes("YOUR_")) {
    return { ok: false, error: "Supabase publishable key is not configured" };
  }
  try {
    const response = await fetchImpl(
      `${config.url}/rest/v1/parking_slots?select=id,slot_name,status,distance_cm,last_updated&order=id.asc`,
      { headers: { apikey: config.publishableKey, Authorization: `Bearer ${config.publishableKey}` } }
    );
    if (!response.ok) return { ok: false, error: `Database request failed (${response.status})` };
    return { ok: true, rows: await response.json() };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Network request failed" };
  }
}

function text(id, value) {
  document.getElementById(id).textContent = value;
}

function renderSlot(slot, stale) {
  const occupied = slot.status === "occupied";
  const card = document.createElement("article");
  card.className = `slot ${occupied ? "occupied" : "available"}${stale ? " stale" : ""}`;
  const top = document.createElement("div"); top.className = "slot-top";
  const name = document.createElement("div"); name.className = "slot-id"; name.textContent = `SLOT ${String(slot.id).padStart(2, "0")}`;
  const badge = document.createElement("div"); badge.className = "badge"; badge.textContent = occupied ? "OCCUPIED" : "AVAILABLE";
  top.append(name, badge);
  const bay = document.createElement("div"); bay.className = "bay";
  const icon = document.createElement("div"); icon.className = "park-icon"; icon.textContent = occupied ? "▰" : "P"; bay.append(icon);
  const meta = document.createElement("div"); meta.className = "meta";
  const state = document.createElement("span"); state.textContent = stale ? "Sensor data stale" : occupied ? "Vehicle detected" : "Ready for parking";
  const distance = document.createElement("span"); distance.textContent = slot.distance_cm == null ? "No reading" : `${slot.distance_cm.toFixed(1)} cm`;
  meta.append(state, distance);
  const updated = document.createElement("div"); updated.className = "slot-updated"; updated.textContent = `Updated ${new Date(slot.updatedMs).toLocaleString()}`;
  card.append(top, bay, meta, updated);
  return card;
}

function renderUnknown() {
  text("totalCount", "—"); text("availableCount", "—"); text("occupiedCount", "—"); text("availableHero", "—");
  text("capacityText", "Parking status unavailable");
  const root = document.getElementById("slots"); root.replaceChildren();
  for (const id of [1, 2]) {
    const card = document.createElement("article"); card.className = "slot unknown";
    const title = document.createElement("div"); title.className = "slot-id"; title.textContent = `SLOT ${String(id).padStart(2, "0")}`;
    const status = document.createElement("div"); status.className = "unknown-message"; status.textContent = "STATUS UNKNOWN";
    card.append(title, status); root.append(card);
  }
}

function renderState(state) {
  const labels = { online: "SYSTEM ONLINE", stale: "STALE SENSOR DATA", connection: "CONNECTION ISSUE" };
  text("systemText", labels[state.systemState]);
  document.getElementById("systemDot").className = `dot ${state.systemState}`;
  const box = document.getElementById("errorBox");
  box.hidden = state.systemState === "online";
  box.textContent = state.systemState === "stale" ? "The database is reachable, but one or more sensors have not reported recently." : state.error ? `Showing the last known state. ${state.error}` : "Showing the last known state.";
  if (!state.snapshot) { renderUnknown(); text("dataMode", "No verified data"); return; }
  const view = state.snapshot;
  text("totalCount", view.total); text("availableCount", view.available); text("occupiedCount", view.occupied);
  text("availableHero", String(view.available).padStart(2, "0"));
  text("capacityText", `${Math.round((view.available / view.total) * 100)}% capacity available`);
  text("dataMode", state.systemState === "online" ? "Live data" : "Last verified data");
  text("lastUpdated", `Last sensor update ${new Date(view.newestUpdatedMs).toLocaleString()}`);
  const root = document.getElementById("slots"); root.replaceChildren(...view.slots.map((slot) => renderSlot(slot, view.staleSlotIds.includes(slot.id))));
}

async function start() {
  const publicConfig = window.PARKSYS_CONFIG || {};
  const config = { url: publicConfig.supabaseUrl, publishableKey: publicConfig.publishableKey };
  let snapshot = null;
  const refresh = async () => {
    const result = await fetchParkingRows(window.fetch.bind(window), config);
    const state = resolveDashboardState(snapshot, result, Date.now(), STALE_AFTER_MS);
    snapshot = state.snapshot;
    renderState(state);
  };
  await refresh();
  window.setInterval(refresh, POLL_MS);
}

if (typeof window !== "undefined" && typeof document !== "undefined") start();
