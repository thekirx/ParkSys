export type DeviceUpdate = { slot_id: 1 | 2; status: "available" | "occupied"; distance_cm: number | null };
export type ValidationResult = { ok: true; value: DeviceUpdate } | { ok: false; status: number; error: string };

function equalTokens(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return difference === 0;
}

export function validateDeviceRequest(
  method: string,
  suppliedToken: string | null,
  configuredToken: string | undefined,
  body: unknown
): ValidationResult {
  if (method !== "POST") return { ok: false, status: 405, error: "Method not allowed" };
  if (!configuredToken) return { ok: false, status: 500, error: "Server configuration error" };
  if (!suppliedToken || !equalTokens(suppliedToken, configuredToken)) return { ok: false, status: 401, error: "Unauthorized" };
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, status: 400, error: "Invalid request body" };
  const candidate = body as Record<string, unknown>;
  if (!Number.isInteger(candidate.slot_id) || (candidate.slot_id !== 1 && candidate.slot_id !== 2)) {
    return { ok: false, status: 400, error: "slot_id must be 1 or 2" };
  }
  if (candidate.status !== "available" && candidate.status !== "occupied") {
    return { ok: false, status: 400, error: "Invalid status" };
  }
  const distance = candidate.distance_cm;
  if (distance !== null && (typeof distance !== "number" || !Number.isFinite(distance) || distance < 2 || distance > 400)) {
    return { ok: false, status: 400, error: "distance_cm must be null or between 2 and 400" };
  }
  return { ok: true, value: { slot_id: candidate.slot_id, status: candidate.status, distance_cm: distance as number | null } };
}
