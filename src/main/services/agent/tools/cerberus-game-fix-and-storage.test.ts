import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  isAllowedConfigExtension,
  isPathInsideRoots,
  mergeWineDllOverrides,
  resolveGameInstallRoot,
  resolveOriginalPathFromBackup,
  upsertIniKey,
} from "./cerberus-game-fix-helpers.ts";
import {
  formatBytes,
  matchesInstalledGameTitle,
} from "./cerberus-storage-actions.ts";
import { CERBERUS_SANDBOX_DTS } from "../sandbox/cerberus-sandbox-types.ts";

describe("cerberus-game-fix-helpers", () => {
  it("validates allowed config extensions and directory allowlists", () => {
    assert.equal(isAllowedConfigExtension("/games/cyberpunk/config.ini"), true);
    assert.equal(isAllowedConfigExtension("/games/cyberpunk/settings.json"), true);
    assert.equal(isAllowedConfigExtension("/games/cyberpunk/cxbottle.conf"), true);
    assert.equal(isAllowedConfigExtension("/games/cyberpunk/game.exe"), false);
    assert.equal(isAllowedConfigExtension("/games/cyberpunk/script.sh"), false);

    const roots = ["/Volumes/SSD/Games/Hades", "/Users/me/Bottles/Cerberus"];
    assert.equal(isPathInsideRoots("/Volumes/SSD/Games/Hades/config.ini", roots), true);
    assert.equal(isPathInsideRoots("/Volumes/SSD/Games/Hades/../Other/config.ini", roots), false);
    assert.equal(isPathInsideRoots("/etc/passwd", roots), false);
  });

  it("resolves game install root above Binaries/Win64", () => {
    const root = resolveGameInstallRoot("/Games/EldenRing/Game/Binaries/Win64/game.exe");
    assert.equal(root, path.resolve("/Games/EldenRing/Game"));
  });

  it("upserts INI keys preserving sections and creating new ones when absent", () => {
    const sample = "[Graphics]\nRayTracing=true\nVSync=true\n";
    const updated = upsertIniKey(sample, "Graphics", "RayTracing", "false");
    assert.match(updated, /RayTracing=false/);
    assert.match(updated, /VSync=true/);

    const withNewSection = upsertIniKey(updated, "Audio", "MasterVolume", "80");
    assert.match(withNewSection, /\[Audio\]\nMasterVolume=80/);
  });

  it("merges WINEDLLOVERRIDES safely and resolves backup original path", () => {
    const merged = mergeWineDllOverrides("d3d11=n,b;nvapi64=d", { d3d11: "n", xinput1_3: "n,b" });
    assert.equal(merged, "d3d11=n;nvapi64=d;xinput1_3=n,b");

    const orig = resolveOriginalPathFromBackup(
      "/Games/Test/settings.cerberus-bak-2026-12-02T23-00-00-000Z.ini"
    );
    assert.equal(orig, "/Games/Test/settings.ini");
    assert.equal(resolveOriginalPathFromBackup("/Games/Test/settings.ini"), null);
  });
});

describe("cerberus-storage-actions helpers & sandbox DTS", () => {
  it("formats byte sizes and matches installed game titles against repack installers", () => {
    assert.equal(formatBytes(0), "0 B");
    assert.equal(formatBytes(5 * 1024 ** 3), "5.00 GB");

    assert.equal(
      matchesInstalledGameTitle("Cyberpunk 2077 [FitGirl Repack].zip", "Cyberpunk 2077"),
      true
    );
    assert.equal(
      matchesInstalledGameTitle("Elden.Ring.v1.12.DODI.Repack", "Elden Ring"),
      true
    );
    assert.equal(
      matchesInstalledGameTitle("Hollow Knight Silksong.iso", "Cyberpunk 2077"),
      false
    );
  });

  it("exposes gameFix, storage, and music namespaces in CERBERUS_SANDBOX_DTS", () => {
    assert.match(CERBERUS_SANDBOX_DTS, /gameFix:/);
    assert.match(CERBERUS_SANDBOX_DTS, /setDllOverrides/);
    assert.match(CERBERUS_SANDBOX_DTS, /storage:/);
    assert.match(CERBERUS_SANDBOX_DTS, /findLeftoverInstallers/);
    assert.match(CERBERUS_SANDBOX_DTS, /music:/);
    assert.match(CERBERUS_SANDBOX_DTS, /getNovidades/);
    assert.match(CERBERUS_SANDBOX_DTS, /discoverPodcasts/);
    assert.match(CERBERUS_SANDBOX_DTS, /openScreen/);
  });
});
