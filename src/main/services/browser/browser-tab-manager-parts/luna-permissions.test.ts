import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { LunaPermissionGrants, lunaPermissionKey } from "./luna-permissions.js";

const luna = "https://luna.amazon.com/game/game-id";

test("Luna grants are scoped to verified cloud origins and individual game permissions", () => {
  assert.equal(lunaPermissionKey(true, luna, luna, "fullscreen"), "https://luna.amazon.com|fullscreen");
  assert.equal(lunaPermissionKey(true, luna, luna, "screen-wake-lock"), lunaPermissionKey(true, luna, luna, "wakeLockScreen"));
  assert.equal(lunaPermissionKey(false, luna, luna, "fullscreen"), null);
  assert.equal(lunaPermissionKey(true, luna, "https://other.example", "fullscreen"), null);
  assert.equal(lunaPermissionKey(true, "https://luna.amazon.com.example", "https://luna.amazon.com.example", "fullscreen"), null);
  assert.equal(lunaPermissionKey(true, luna, luna, "display-capture"), null);
});

test("approved permissions survive a fresh browser grant store", () => {
  const temporary = mkdtempSync(path.join(os.tmpdir(), "luna-permissions-"));
  try {
    const file = path.join(temporary, "grants.json");
    const key = "https://luna.amazon.com|fullscreen";
    const grants = new LunaPermissionGrants(file);
    assert.equal(grants.has(key), false);
    grants.remember(key);
    grants.remember(key);
    assert.equal(new LunaPermissionGrants(file).has(key), true);
    assert.equal(new LunaPermissionGrants(file).has("https://luna.amazon.com|keyboardLock"), false);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
