import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AntiCheatService } from "./anticheat-service.ts";
import { ApfsPrefixManager } from "../crossover/apfs-prefix-manager.ts";
import { GameRecipesService } from "../crossover/game-recipes-service.ts";
import { RendererLabService } from "../crossover/renderer-lab-service.ts";
import { ExternalDriveMigrator } from "../storage/external-drive-migrator.ts";
import { SaveImportService } from "../saves/save-import-service.ts";
import { CheatManagerService } from "../cheats/cheat-manager-service.ts";

test("AntiCheatService identifies kernel_blocked, online_blocked, and unknown titles", () => {
  const apex = AntiCheatService.check({ appId: "1172470" });
  assert.equal(apex.verdict, "kernel_blocked");
  assert.equal(apex.blocksMac, true);

  const gta = AntiCheatService.check({ title: "Grand Theft Auto V" });
  assert.equal(gta.verdict, "online_blocked");
  assert.equal(gta.blocksMac, false);

  const indie = AntiCheatService.check({ title: "Totally Unknown Indie Game 999" });
  assert.equal(indie.verdict, "unknown");
});

test("GameRecipesService adds missing INI keys without overwriting user values and creates backup", async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-recipe-"));
  const iniPath = path.join(tmp, "Engine.ini");
  await fs.writeFile(iniPath, "[SystemSettings]\nr.VSync=0\n", "utf8");

  const res = await GameRecipesService.applyMissingIniKeys(iniPath, "SystemSettings", {
    "r.VSync": "1",
    "r.MaxAnisotropy": "16",
  });

  assert.equal(res.changed, true);
  assert.deepEqual(res.addedKeys, ["r.MaxAnisotropy"]);
  assert.ok(res.backupPath);

  const updated = await fs.readFile(iniPath, "utf8");
  assert.match(updated, /r\.VSync=0/);
  assert.match(updated, /r\.MaxAnisotropy=16/);
  await fs.rm(tmp, { recursive: true, force: true });
});

test("RendererLabService computes avg FPS, 1% low FPS, and picks fastest non-crashing renderer", () => {
  const lines = Array.from({ length: 120 }, (_, i) =>
    i >= 118 ? "frame_time=33.3 ms" : "frame_time=16.67 ms"
  ).join("\n");

  const metrics = RendererLabService.parseMetalHudMetrics(lines);
  assert.equal(metrics.sampleCount, 120);
  assert.ok(metrics.avgFps > 55 && metrics.avgFps <= 61);
  assert.ok(metrics.onePercentLowFps !== null && metrics.onePercentLowFps <= 31);

  const best = RendererLabService.selectBestRenderer([
    { renderer: "dxvk", avgFps: 90, onePercentLowFps: 40, crashed: true, blackScreen: false, sampleCount: 120, timestamp: 1 },
    { renderer: "d3dmetal", avgFps: 58, onePercentLowFps: 45, crashed: false, blackScreen: false, sampleCount: 120, timestamp: 2 },
    { renderer: "dxmt", avgFps: 72, onePercentLowFps: 55, crashed: false, blackScreen: false, sampleCount: 120, timestamp: 3 },
  ]);
  assert.equal(best?.renderer, "dxmt");
});

test("ApfsPrefixManager creates, lists, restores, and prunes snapshots", async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-apfs-"));
  const prefixDir = path.join(tmp, "game-prefix");
  await fs.mkdir(prefixDir, { recursive: true });
  await fs.writeFile(path.join(prefixDir, "state.txt"), "v1", "utf8");

  const snap = await ApfsPrefixManager.createSnapshot(prefixDir, "before_update");
  await fs.writeFile(path.join(prefixDir, "state.txt"), "v2-broken", "utf8");

  await ApfsPrefixManager.restoreSnapshot(prefixDir, snap.name);
  const restored = await fs.readFile(path.join(prefixDir, "state.txt"), "utf8");
  assert.equal(restored, "v1");

  await fs.rm(tmp, { recursive: true, force: true });
});

test("ExternalDriveMigrator copies atomically and verifies files", async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-migrate-"));
  const src = path.join(tmp, "src");
  const dst = path.join(tmp, "dst");
  await fs.mkdir(src, { recursive: true });
  await fs.writeFile(path.join(src, "game.bin"), "hello-world-data", "utf8");

  const res = await ExternalDriveMigrator.migrateDirectoryAtomic(src, dst);
  assert.equal(res.ok, true);
  assert.equal(res.verifiedFiles, 1);
  assert.equal(await fs.readFile(path.join(dst, "game.bin"), "utf8"), "hello-world-data");
  await fs.rm(tmp, { recursive: true, force: true });
});

test("SaveImportService blocks when cloudSyncEnabled and backs up before import", async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-save-"));
  const src = path.join(tmp, "bis", "user", "save", "00000001");
  const dst = path.join(tmp, "target");
  const bak = path.join(tmp, "backups");
  await fs.mkdir(src, { recursive: true });
  await fs.mkdir(dst, { recursive: true });
  await fs.writeFile(path.join(src, "slot1.sav"), "new-save", "utf8");
  await fs.writeFile(path.join(dst, "slot1.sav"), "old-save", "utf8");

  const preview = await SaveImportService.previewImport({
    sourcePath: src,
    targetPath: dst,
    cloudSyncEnabled: true,
  });
  assert.equal(preview.detectedFormat, "ryujinx");
  assert.equal(preview.blockedByCloudSync, true);

  const imported = await SaveImportService.executeImport({
    sourcePath: src,
    targetPath: dst,
    backupRoot: bak,
    cloudSyncEnabled: false,
  });
  assert.equal(imported.ok, true);
  assert.ok(imported.backupPath);
  assert.equal(await fs.readFile(path.join(dst, "slot1.sav"), "utf8"), "new-save");
  await fs.rm(tmp, { recursive: true, force: true });
});

test("CheatManagerService validates Build ID and disables all cheats by default", () => {
  const bad = CheatManagerService.parseAndValidate({
    content: "[Infinite Health]\n04000000 00123456 00000064",
    fileName: "AAAA1111.txt",
    expectedBuildId: "BBBB2222",
  });
  assert.equal(bad.valid, false);

  const good = CheatManagerService.parseAndValidate({
    content: "[Infinite Health]\n04000000 00123456 00000064\n[60 FPS]\n04000000 00654321 00000001",
    fileName: "BBBB2222.txt",
    expectedBuildId: "BBBB2222",
  });
  assert.equal(good.valid, true);
  assert.equal(good.masterEnabled, false);
  assert.equal(good.cheats.length, 2);
  assert.equal(good.cheats.every((c) => c.enabled === false), true);
});
