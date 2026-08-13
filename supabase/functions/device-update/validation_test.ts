import { assertEquals } from "jsr:@std/assert@1";
import { validateDeviceRequest } from "./validation.ts";

Deno.test("accepts a valid occupied update", () => {
  assertEquals(validateDeviceRequest("POST", "device-secret", "device-secret", {
    slot_id: 1, status: "occupied", distance_cm: 12.4
  }), { ok: true, value: { slot_id: 1, status: "occupied", distance_cm: 12.4 } });
});

Deno.test("accepts a null distance", () => {
  assertEquals(validateDeviceRequest("POST", "device-secret", "device-secret", {
    slot_id: 1, status: "available", distance_cm: null
  }).ok, true);
});

for (const [name, method, supplied, configured, body, status] of [
  ["rejects non-POST", "GET", "device-secret", "device-secret", {}, 405],
  ["rejects a missing token", "POST", null, "device-secret", {}, 401],
  ["rejects a wrong token", "POST", "wrong", "device-secret", {}, 401],
  ["rejects an empty configured token", "POST", "x", "", {}, 500],
  ["rejects legacy slot 2", "POST", "device-secret", "device-secret", { slot_id: 2, status: "available", distance_cm: 20 }, 400],
  ["rejects slot 3", "POST", "device-secret", "device-secret", { slot_id: 3, status: "available", distance_cm: 20 }, 400],
  ["rejects invalid status", "POST", "device-secret", "device-secret", { slot_id: 1, status: "free", distance_cm: 20 }, 400],
  ["rejects string distance", "POST", "device-secret", "device-secret", { slot_id: 1, status: "available", distance_cm: "20" }, 400],
  ["rejects out-of-range distance", "POST", "device-secret", "device-secret", { slot_id: 1, status: "available", distance_cm: 401 }, 400]
] as const) {
  Deno.test(name, () => {
    const result = validateDeviceRequest(method, supplied, configured, body);
    assertEquals(result.ok, false);
    if (!result.ok) assertEquals(result.status, status);
  });
}
