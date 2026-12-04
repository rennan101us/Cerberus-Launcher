import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  applyInstallerSafeBottleConfig,
  ensureBottleReadyForGaming,
  recoverOrphanedInstallerBottles,
  restoreBottleOptimalConfig,
  SAFE_MODE_BACKUP_FILE,
  SAFE_MODE_LOCK_FILE,
} from "./installer-safe-bottle.ts";

describe("installer-safe-bottle dynamic protection & auto-heal", () => {
  it("never overwrites existing .inst_bak on repeated applyInstallerSafeBottleConfig calls", async () => {
    const tmpBottle = fs.mkdtempSync(path.join(os.tmpdir(), "cerb-safe-dup-"));
    try {
      const confPath = path.join(tmpBottle, "cxbottle.conf");
      const cleanConf = `[EnvironmentVariables]\n"CX_GRAPHICS_BACKEND" = "d3dmetal"\n"WINEMSYNC" = "1"\n`;
      fs.writeFileSync(confPath, cleanConf, "utf-8");

      await applyInstallerSafeBottleConfig(tmpBottle, process.pid);
      // Second call while already in safe mode must preserve original clean backup
      const secondBackup = await applyInstallerSafeBottleConfig(
        tmpBottle,
        process.pid
      );
      assert.equal(secondBackup, cleanConf);

      await restoreBottleOptimalConfig(tmpBottle);
      assert.equal(fs.readFileSync(confPath, "utf-8"), cleanConf);
      assert.equal(
        fs.existsSync(path.join(tmpBottle, SAFE_MODE_LOCK_FILE)),
        false
      );
      assert.equal(
        fs.existsSync(path.join(tmpBottle, SAFE_MODE_BACKUP_FILE)),
        false
      );
    } finally {
      fs.rmSync(tmpBottle, { recursive: true, force: true });
    }
  });

  it("keeps cxbottle.conf untouched while an active installer PID holds the lock", async () => {
    const tmpBottle = fs.mkdtempSync(
      path.join(os.tmpdir(), "cerb-safe-active-")
    );
    try {
      const confPath = path.join(tmpBottle, "cxbottle.conf");
      fs.writeFileSync(
        confPath,
        `[EnvironmentVariables]\n"CX_GRAPHICS_BACKEND" = "d3dmetal"\n`,
        "utf-8"
      );

      await applyInstallerSafeBottleConfig(tmpBottle, process.pid);
      const res = await ensureBottleReadyForGaming(tmpBottle, {
        backend: "d3dmetal",
        syncMode: "msync",
      });
      assert.equal(res.status, "installer-active");
      const conf = fs.readFileSync(confPath, "utf-8");
      assert.ok(conf.includes('"CX_GRAPHICS_BACKEND" = "wined3d"'));
    } finally {
      fs.rmSync(tmpBottle, { recursive: true, force: true });
    }
  });

  it("auto-restores backup and syncs CX_GRAPHICS_BACKEND when lock PID is dead", async () => {
    const tmpBottle = fs.mkdtempSync(path.join(os.tmpdir(), "cerb-safe-dead-"));
    try {
      const confPath = path.join(tmpBottle, "cxbottle.conf");
      fs.writeFileSync(
        confPath,
        `[EnvironmentVariables]\n"CX_GRAPHICS_BACKEND" = "d3dmetal"\n`,
        "utf-8"
      );

      await applyInstallerSafeBottleConfig(tmpBottle, 999999);
      const res = await ensureBottleReadyForGaming(tmpBottle, {
        backend: "d3dmetal",
        syncMode: "msync",
        metalFx: true,
      });
      assert.equal(res.status, "restored-backup");
      const conf = fs.readFileSync(confPath, "utf-8");
      assert.ok(conf.includes('"CX_GRAPHICS_BACKEND" = "d3dmetal"'));
      assert.ok(conf.includes('"D3DM_MTL4" = "1"'));
      assert.ok(conf.includes('"D3DM_ENABLE_METALFX" = "1"'));
      assert.equal(conf.includes("WINE_CPU_TOPOLOGY"), false);
    } finally {
      fs.rmSync(tmpBottle, { recursive: true, force: true });
    }
  });

  it("auto-heals orphaned safe-mode artifacts even when .inst_bak is missing", async () => {
    const tmpBottle = fs.mkdtempSync(
      path.join(os.tmpdir(), "cerb-safe-orphan-")
    );
    try {
      const confPath = path.join(tmpBottle, "cxbottle.conf");
      fs.writeFileSync(
        confPath,
        [
          "[EnvironmentVariables]",
          '"CX_GRAPHICS_BACKEND" = "wined3d"',
          '"WINE_CPU_TOPOLOGY" = "2:0,1"',
          '"NUMBER_OF_PROCESSORS" = "2"',
          '"OMP_NUM_THREADS" = "2"',
          '"WINEDLLOVERRIDES" = "isdone=n,b;unarc=n,b"',
          '"D3DM_MTL4" = "0"',
        ].join("\n"),
        "utf-8"
      );

      const res = await ensureBottleReadyForGaming(tmpBottle, {
        backend: "d3dmetal",
        syncMode: "msync",
      });
      assert.equal(res.status, "sanitized-orphan");
      const conf = fs.readFileSync(confPath, "utf-8");
      assert.ok(conf.includes('"CX_GRAPHICS_BACKEND" = "d3dmetal"'));
      assert.ok(conf.includes('"D3DM_MTL4" = "1"'));
      assert.equal(conf.includes("WINE_CPU_TOPOLOGY"), false);
      assert.equal(conf.includes("WINEDLLOVERRIDES"), false);
    } finally {
      fs.rmSync(tmpBottle, { recursive: true, force: true });
    }
  });

  it("recovers orphaned bottles on boot while skipping active ones", async () => {
    const bottlesRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), "cerb-bottles-root-")
    );
    try {
      const deadBottle = path.join(bottlesRoot, "DeadBottle");
      const activeBottle = path.join(bottlesRoot, "ActiveBottle");
      fs.mkdirSync(deadBottle);
      fs.mkdirSync(activeBottle);

      fs.writeFileSync(
        path.join(deadBottle, "cxbottle.conf"),
        `[EnvironmentVariables]\n"CX_GRAPHICS_BACKEND" = "d3dmetal"\n`,
        "utf-8"
      );
      fs.writeFileSync(
        path.join(activeBottle, "cxbottle.conf"),
        `[EnvironmentVariables]\n"CX_GRAPHICS_BACKEND" = "d3dmetal"\n`,
        "utf-8"
      );

      await applyInstallerSafeBottleConfig(deadBottle, 999999);
      await applyInstallerSafeBottleConfig(activeBottle, process.pid);

      const recovered = await recoverOrphanedInstallerBottles(bottlesRoot);
      assert.deepEqual(recovered, ["DeadBottle"]);
      assert.ok(
        fs
          .readFileSync(path.join(deadBottle, "cxbottle.conf"), "utf-8")
          .includes('"CX_GRAPHICS_BACKEND" = "d3dmetal"')
      );
      assert.ok(
        fs
          .readFileSync(path.join(activeBottle, "cxbottle.conf"), "utf-8")
          .includes('"CX_GRAPHICS_BACKEND" = "wined3d"')
      );
    } finally {
      fs.rmSync(bottlesRoot, { recursive: true, force: true });
    }
  });
});
