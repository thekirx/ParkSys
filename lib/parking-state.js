export class ParkingDataError extends Error {}

export function normalizeSlots(rows) {
  if (!Array.isArray(rows) || rows.length !== 2) throw new ParkingDataError("Expected two parking slots");
  const slots = rows.map((row) => {
    if (!row || !Number.isInteger(row.id) || ![1, 2].includes(row.id)) throw new ParkingDataError("Invalid slot id");
    if (!['available', 'occupied'].includes(row.status)) throw new ParkingDataError("Invalid slot status");
    if (typeof row.slot_name !== "string" || !row.slot_name.trim()) throw new ParkingDataError("Invalid slot name");
    if (row.distance_cm !== null && (typeof row.distance_cm !== "number" || !Number.isFinite(row.distance_cm))) {
      throw new ParkingDataError("Invalid distance");
    }
    const updatedMs = Date.parse(row.last_updated);
    if (!Number.isFinite(updatedMs)) throw new ParkingDataError("Invalid timestamp");
    return { ...row, updatedMs };
  }).sort((a, b) => a.id - b.id);
  if (slots[0].id !== 1 || slots[1].id !== 2) throw new ParkingDataError("Missing or duplicate slot");
  return slots;
}

export function deriveParkingView(slots, nowMs, staleAfterMs) {
  const staleSlotIds = slots.filter((slot) => nowMs - slot.updatedMs > staleAfterMs).map((slot) => slot.id);
  const available = slots.filter((slot) => slot.status === "available").length;
  return {
    slots,
    total: slots.length,
    available,
    occupied: slots.length - available,
    newestUpdatedMs: Math.max(...slots.map((slot) => slot.updatedMs)),
    staleSlotIds,
    systemState: staleSlotIds.length ? "stale" : "online"
  };
}

export function resolveDashboardState(previousSnapshot, result, nowMs, staleAfterMs) {
  if (!result.ok) return { snapshot: previousSnapshot, systemState: "connection", error: result.error };
  try {
    const snapshot = deriveParkingView(normalizeSlots(result.rows), nowMs, staleAfterMs);
    return { snapshot, systemState: snapshot.systemState, error: null };
  } catch (error) {
    return { snapshot: previousSnapshot, systemState: "connection", error: error.message };
  }
}
