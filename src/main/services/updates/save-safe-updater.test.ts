import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  applySaveSafeSwap,
  cleanupSaveSafeRollback,
  rollbackSaveSafeSwap,
} from "./save-safe-updater.ts";

test("applySaveSafeSwap preserves local saves/configs and supports full rollback", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "cerberus-update-test-"));
  try {
    const gameDir = path.join(root, "MyGame");
    const stagingDir = path.join(root, "MyGame.__staging");
    const saveBackupDir = path.join(root, "backups", "pre-update");

    // Create v1.0 game with user save and config
    fs.mkdirSync(path.join(gameDir, "Saves"), { recursive: true });
    fs.writeFileSync(path.join(gameDir, "game.exe"), "v1.0-binary");
    fs.writeFileSync(path.join(gameDir, "Saves", "slot1.sav"), "my-precious-save");
    fs.writeFileSync(path.join(gameDir, "user.cfg"), "fov=100");

    // Create v1.1 staging build (without user save)
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.writeFileSync(path.join(stagingDir, "game.exe"), "v1.1-binary");

    const result = applySaveSafeSwap({
      gameDir,
      stagingDir,
      saveBackupDir,
      timestamp: 12345,
    });

    // New binary is live AND user saves/configs are preserved
    assert.equal(fs.readFileSync(path.join(gameDir, "game.exe"), "utf8"), "v1.1-binary");
    assert.equal(
      fs.readFileSync(path.join(gameDir, "Saves", "slot1.sav"), "utf8"),
      "my-precious-save"
    );
    assert.equal(fs.readFileSync(path.join(gameDir, "user.cfg"), "utf8"), "fov=100");
    assert.ok(fs.existsSync(result.rollbackPath));

    // Rollback restores v1.0 binary intact
    rollbackSaveSafeSwap({ gameDir, rollbackPath: result.rollbackPath });
    assert.equal(fs.readFileSync(path.join(gameDir, "game.exe"), "utf8"), "v1.0-binary");
    assert.equal(
      fs.readFileSync(path.join(gameDir, "Saves", "slot1.sav"), "utf8"),
      "my-precious-save"
    );

    // Cleanup removes any leftover rollback dir
    fs.mkdirSync(result.rollbackPath, { recursive: true });
    cleanupSaveSafeRollback(result.rollbackPath);
    assert.equal(fs.existsSync(result.rollbackPath), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
