import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("real firmware secrets are ignored and only the example is tracked", () => {
  assert.match(read(".gitignore"), /^firmware\/secrets\.h$/m);
  const tracked = execFileSync("git", ["ls-files"], { encoding: "utf8" });
  assert.doesNotMatch(tracked, /^firmware\/secrets\.h$/m);
  assert.match(tracked, /^firmware\/secrets\.example\.h$/m);
});

test("firmware uses one protected Slot 1 and only its confirmed GPIO mapping", () => {
  const sketch = read("firmware/parksys_esp32.ino");
  assert.match(sketch, /#include "secrets\.h"/);
  assert.doesNotMatch(sketch, /\/rest\/v1\/parking_slots/);
  for (const assignment of ["TRIG = 18", "ECHO = 19", "RED = 25", "GREEN = 26"]) {
    assert.match(sketch, new RegExp(assignment));
  }
  assert.doesNotMatch(sketch, /TRIG_2|ECHO_2|RED_2|GREEN_2|slot2|Sensor 2|Slot 2/);
  assert.doesNotMatch(sketch, /\b(22|23|32|33)\b/);
});

test("tracked source contains no filled private credential", () => {
  const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).trim().split("\n");
  for (const file of files) {
    const value = read(file);
    assert.doesNotMatch(value, /eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\./, `${file} contains a JWT-like credential`);
    assert.doesNotMatch(value, /WIFI_PASSWORD\s*=\s*"(?!YOUR_)[^"]+"/, `${file} contains a Wi-Fi password`);
  }
});
