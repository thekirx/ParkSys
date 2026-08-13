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

test("firmware uses the protected function and confirmed GPIO mapping", () => {
  const sketch = read("firmware/parksys_esp32.ino");
  assert.match(sketch, /#include "secrets\.h"/);
  assert.doesNotMatch(sketch, /\/rest\/v1\/parking_slots/);
  for (const assignment of ["TRIG_1 = 18", "ECHO_1 = 19", "RED_1 = 25", "GREEN_1 = 26", "TRIG_2 = 22", "ECHO_2 = 23", "RED_2 = 32", "GREEN_2 = 33"]) {
    assert.match(sketch, new RegExp(assignment));
  }
});

test("tracked source contains no filled private credential", () => {
  const files = execFileSync("git", ["ls-files"], { encoding: "utf8" }).trim().split("\n");
  for (const file of files) {
    const value = read(file);
    assert.doesNotMatch(value, /eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\./, `${file} contains a JWT-like credential`);
    assert.doesNotMatch(value, /WIFI_PASSWORD\s*=\s*"(?!YOUR_)[^"]+"/, `${file} contains a Wi-Fi password`);
  }
});
