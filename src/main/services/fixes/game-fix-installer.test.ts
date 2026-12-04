import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  backupOriginalDll,
  detectGameLocations,
  injectSpacewarConfigs,
  rollbackFixFiles,
} from "./game-fix-installer.js";
import type { Game } from "@types";

test("detectGameLocations detects binaries and CrossOver bottles", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cerb-fix-test-"));
  const fakeExe = path.join(tmpDir, "game.exe");
  fs.writeFileSync(fakeExe, "fake binary");
  const fakeDll = path.join(tmpDir, "steam_api64.dll");
  fs.writeFileSync(fakeDll, "fake dll");

  const game: Game = {
    title: "Test Game",
    shop: "custom",
    objectId: "test-1",
    playTimeInMilliseconds: 0,
    lastTimePlayed: null,
    remoteId: null,
    isDeleted: false,
    executablePath: fakeExe,
    iconUrl: null,
    libraryHeroImageUrl: null,
    logoImageUrl: null,
  };

  const detected = detectGameLocations(game);
  assert.ok(detected);
  assert.equal(detected?.binaryDir, tmpDir);
  assert.equal(detected?.hasSteamApi, true);
  assert.equal(detected?.hasBackup, false);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("backupOriginalDll and rollbackFixFiles work atomically", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cerb-backup-test-"));
  const fakeDll = path.join(tmpDir, "steam_api64.dll");
  fs.writeFileSync(fakeDll, "original-dll-contents");

  // Create backup
  const backedUp = await backupOriginalDll(fakeDll);
  assert.equal(backedUp, true);
  assert.ok(fs.existsSync(`${fakeDll}.cerberus_backup`));

  // Second backup attempt should return false (already backed up)
  const backedUpTwice = await backupOriginalDll(fakeDll);
  assert.equal(backedUpTwice, false);

  // Inject Spacewar configs
  const injected = await injectSpacewarConfigs(tmpDir, 480);
  assert.ok(injected.includes("steam_appid.txt"));
  assert.equal(
    fs.readFileSync(path.join(tmpDir, "steam_appid.txt"), "utf8").trim(),
    "480"
  );

  // Overwrite original DLL with "patched"
  fs.writeFileSync(fakeDll, "patched-dll-contents");

  // Rollback
  const rollback = await rollbackFixFiles({
    gameDir: tmpDir,
    binaryDir: tmpDir,
    hasSteamApi: true,
    steamApiDllPath: fakeDll,
    hasBackup: true,
    isCrossOverBottle: false,
  });

  assert.equal(rollback.success, true);
  assert.equal(rollback.restored, true);
  assert.equal(fs.readFileSync(fakeDll, "utf8"), "original-dll-contents");
  assert.ok(!fs.existsSync(`${fakeDll}.cerberus_backup`));
  assert.ok(!fs.existsSync(path.join(tmpDir, "steam_appid.txt")));

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
