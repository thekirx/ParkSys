import { validateDeviceRequest } from "./validation.ts";

const json = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});

Deno.serve(async (request) => {
  let body: unknown = null;
  if (request.method === "POST") {
    try { body = await request.json(); } catch { return json(400, { error: "Invalid JSON" }); }
  }
  const validation = validateDeviceRequest(
    request.method,
    request.headers.get("x-device-token"),
    Deno.env.get("DEVICE_TOKEN"),
    body
  );
  if (!validation.ok) return json(validation.status, { error: validation.error });

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!projectUrl || !serviceKey) return json(500, { error: "Server configuration error" });
  const update = validation.value;
  try {
    const response = await fetch(`${projectUrl}/rest/v1/parking_slots?id=eq.${update.slot_id}&select=id`, {
      method: "PATCH",
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
        "content-type": "application/json",
        prefer: "return=representation"
      },
      body: JSON.stringify({ status: update.status, distance_cm: update.distance_cm })
    });
    if (!response.ok) {
      console.error("parking_slots update failed", response.status);
      return json(502, { error: "Database update failed" });
    }
    const rows = await response.json();
    if (!Array.isArray(rows) || rows.length !== 1) return json(404, { error: "Parking slot not found" });
    return json(200, { ok: true, slot_id: update.slot_id });
  } catch (error) {
    console.error("device-update request failed", error instanceof Error ? error.message : "unknown error");
    return json(502, { error: "Database update failed" });
  }
});
