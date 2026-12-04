import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  applyInstallerSafeBottleConfig,
  autoFixFitGirlRepack,
  buildInstallerEnvOverrides,
  buildInstallerWineArgs,
  cleanupStaleInnoTempDirs,
  detectRepackInstaller,
  prepareShortInstallerLink,
  removeShortInstallerLink,
  restoreBottleOptimalConfig,
  startRepackTempInterceptor,
  syncExtractorTools,
} from "./wine-installer-helpers.js";

describe("FitGirl / repack safe installer mode helpers", () => {
  it("detects FitGirl installer by directory contents and path", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fg-detect-"));
    try {
      const setupPath = path.join(tmp, "setup.exe");
      fs.writeFileSync(setupPath, "mz");
      fs.writeFileSync(path.join(tmp, "fg-01.bin"), "bin");

      const detected = detectRepackInstaller(setupPath);
      assert.equal(detected.isRepack, true);
      assert.equal(detected.isFitGirl, true);

      const nonRepackDir = fs.mkdtempSync(
        path.join(os.tmpdir(), "normal-setup-")
      );
      const normalExe = path.join(nonRepackDir, "installer.exe");
      fs.writeFileSync(normalExe, "mz");
      const notRepack = detectRepackInstaller(normalExe);
      assert.equal(notRepack.isRepack, false);
      assert.equal(notRepack.isFitGirl, false);
      fs.rmSync(nonRepackDir, { recursive: true, force: true });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("builds safe env overrides disabling msync, d3dmetal, and rosetta avx for repacks", () => {
    const env = buildInstallerEnvOverrides(true);
    assert.equal(env.WINEMSYNC, "0");
    assert.equal(env.WINEESYNC, "0");
    assert.equal(env.WINED3DMETAL, "0");
    assert.equal(env.D3DM_MTL4, "0");
    assert.equal(env.ROSETTA_ADVERTISE_AVX, "0");
    assert.equal(env.ROSETTA_ENABLE_AVX, "0");
    assert.equal(env.WINEDLLOVERRIDES, "isdone=n,b;unarc=n,b");
    assert.equal(env.WINE_LARGE_ADDRESS_AWARE, "0");
    assert.equal(env.WINE_CPU_TOPOLOGY, "2:0,1");
    assert.equal(env.NUMBER_OF_PROCESSORS, "2");
    assert.equal(env.OMP_NUM_THREADS, "2");

    const normal = buildInstallerEnvOverrides(false);
    assert.equal(normal.WINED3DMETAL, "0");
    assert.equal(normal.WINEMSYNC, undefined);
  });

  it("builds CrossOver CLI args with clean Windows defaults and single --env flag", () => {
    const envOverrides = buildInstallerEnvOverrides(true);
    const args = buildInstallerWineArgs({
      bottleName: "Head Bottle",
      windowsWorkingDir: String.raw`C:\_fg_inst`,
      windowsPath: String.raw`C:\_fg_inst\setup.exe`,
      ext: ".exe",
      isRepack: true,
      extraArgs: ["/VERYSILENT"],
      envOverrides,
    });

    const winverIdx = args.indexOf("--winver");
    assert.equal(winverIdx, -1);

    const dllIdx = args.indexOf("--dll");
    assert.equal(dllIdx, -1);

    const envFlagCount = args.filter((item) => item === "--env").length;
    assert.equal(envFlagCount, 1);
    const envIdx = args.indexOf("--env");
    assert.match(args[envIdx + 1], /\bWINEMSYNC=0\b/);
    assert.match(args[envIdx + 1], /\bROSETTA_ADVERTISE_AVX=0\b/);

    const cxAppIdx = args.indexOf("--cx-app");
    assert.equal(args[cxAppIdx + 1], String.raw`C:\_fg_inst\setup.exe`);
    assert.equal(args.at(-1), "/VERYSILENT");
  });

  it("prepares and cleans short _fg_inst symlink and stale Inno temp dirs", () => {
    const tmpBottle = fs.mkdtempSync(path.join(os.tmpdir(), "fg-bottle-"));
    const tmpInstallerDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "fg-source-verylong-folder-")
    );
    try {
      const tempDir = path.join(
        tmpBottle,
        "drive_c",
        "users",
        "crossover",
        "Temp"
      );
      fs.mkdirSync(path.join(tempDir, "is-7UK4M.tmp"), { recursive: true });
      fs.mkdirSync(path.join(tempDir, "keep-me"), { recursive: true });

      const removed = cleanupStaleInnoTempDirs(tmpBottle);
      assert.equal(removed, 1);
      assert.equal(fs.existsSync(path.join(tempDir, "is-7UK4M.tmp")), false);
      assert.equal(fs.existsSync(path.join(tempDir, "keep-me")), true);

      const link = prepareShortInstallerLink(
        tmpBottle,
        tmpInstallerDir,
        "setup.exe"
      );
      assert.ok(link.linkPath);
      assert.equal(link.windowsWorkingDir, String.raw`C:\_fg_inst`);
      assert.equal(link.windowsPath, String.raw`C:\_fg_inst\setup.exe`);
      assert.equal(fs.lstatSync(link.linkPath!).isSymbolicLink(), true);

      removeShortInstallerLink(link.linkPath!);
      assert.equal(fs.existsSync(link.linkPath!), false);
    } finally {
      fs.rmSync(tmpBottle, { recursive: true, force: true });
      fs.rmSync(tmpInstallerDir, { recursive: true, force: true });
    }
  });

  it("auto-patches FitGirl repack directory with thread-capped cls.ini and arc.ini", () => {
    const tmpRepack = fs.mkdtempSync(path.join(os.tmpdir(), "fg-repack-"));
    try {
      fs.writeFileSync(path.join(tmpRepack, "setup.exe"), "mz");
      fs.writeFileSync(path.join(tmpRepack, "fg-01.bin"), "bin");

      const applied = autoFixFitGirlRepack(tmpRepack);
      assert.equal(applied, true);

      const clsContent = fs.readFileSync(
        path.join(tmpRepack, "cls.ini"),
        "utf8"
      );
      assert.ok(
        clsContent.includes("Threads=1") || clsContent.includes("Threads=2")
      );
      assert.ok(clsContent.includes("Memory=512m"));

      const arcContent = fs.readFileSync(
        path.join(tmpRepack, "arc.ini"),
        "utf8"
      );
      assert.ok(arcContent.includes("-t1") || arcContent.includes("-t2"));
    } finally {
      fs.rmSync(tmpRepack, { recursive: true, force: true });
    }
  });

  it("temporarily switches bottle cxbottle.conf to safe installer mode and restores it", async () => {
    const tmpBottle = fs.mkdtempSync(path.join(os.tmpdir(), "fg-bottle-conf-"));
    try {
      const confPath = path.join(tmpBottle, "cxbottle.conf");
      const initialConf = `[EnvironmentVariables]\nWINEMSYNC="1"\nROSETTA_ADVERTISE_AVX="1"\nWINED3DMETAL="1"\n`;
      fs.writeFileSync(confPath, initialConf, "utf8");

      const backup = await applyInstallerSafeBottleConfig(tmpBottle);
      assert.ok(backup);

      const modified = fs.readFileSync(confPath, "utf8");
      assert.ok(modified.includes('"WINEMSYNC" = "0"'));
      assert.ok(modified.includes('"ROSETTA_ADVERTISE_AVX" = "0"'));
      assert.ok(modified.includes('"WINED3DMETAL" = "0"'));

      await restoreBottleOptimalConfig(tmpBottle, backup);
      const restored = fs.readFileSync(confPath, "utf8");
      assert.equal(restored, initialConf);
      assert.equal(
        fs.existsSync(path.join(tmpBottle, "cxbottle.conf.inst_bak")),
        false
      );
    } finally {
      fs.rmSync(tmpBottle, { recursive: true, force: true });
    }
  });

  it("actively intercepts and patches Inno Setup temporary folders (is-*.tmp)", async () => {
    const tmpBottle = fs.mkdtempSync(path.join(os.tmpdir(), "fg-interceptor-"));
    const tempDir = path.join(
      tmpBottle,
      "drive_c",
      "users",
      "crossover",
      "AppData",
      "Local",
      "Temp"
    );
    fs.mkdirSync(tempDir, { recursive: true });

    const interceptor = startRepackTempInterceptor(tmpBottle);
    try {
      const innoSubDir = path.join(tempDir, "is-ABC12.tmp");
      fs.mkdirSync(innoSubDir, { recursive: true });
      fs.writeFileSync(
        path.join(innoSubDir, "arc.ini"),
        "unpackcmd=xtool.exe decode -t100p - - <stdin> <stdout>\n",
        "utf8"
      );

      // Give watcher/interval a brief tick to process
      await new Promise((resolve) => setTimeout(resolve, 250));

      const patched = fs.readFileSync(path.join(innoSubDir, "arc.ini"), "utf8");
      assert.ok(patched.includes("-t1") || patched.includes("-t2"));
      assert.ok(!patched.includes("-t100p"));
    } finally {
      interceptor.stop();
      fs.rmSync(tmpBottle, { recursive: true, force: true });
    }
  });

  it("synchronizes tools and creates srep/magic/lollypop aliases across target directories", () => {
    const srcDir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-tools-src-"));
    const dstDir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-tools-dst-"));
    try {
      const dummyBin = Buffer.alloc(2048, 0x90);
      fs.writeFileSync(path.join(srcDir, "xtool.exe"), dummyBin);
      fs.writeFileSync(path.join(srcDir, "cls-srep_x86.exe"), dummyBin);
      fs.writeFileSync(path.join(srcDir, "cls-magic2_x86.exe"), dummyBin);
      fs.writeFileSync(path.join(srcDir, "cls-lollypop_x86.exe"), dummyBin);
      fs.writeFileSync(path.join(srcDir, "unarc.dll"), dummyBin);
      // Wizard internal libs that MUST be ignored
      fs.writeFileSync(path.join(srcDir, "idp.dll"), dummyBin);
      fs.writeFileSync(path.join(srcDir, "wintb.dll"), dummyBin);

      const res = syncExtractorTools([srcDir], [dstDir]);
      assert.ok(res.syncedFiles.length >= 5);
      assert.equal(fs.existsSync(path.join(dstDir, "xtool.exe")), true);
      assert.equal(fs.existsSync(path.join(dstDir, "unarc.dll")), true);
      assert.equal(fs.existsSync(path.join(dstDir, "srep.exe")), true);
      assert.equal(fs.existsSync(path.join(dstDir, "magic2.exe")), true);
      assert.equal(fs.existsSync(path.join(dstDir, "lollypop.exe")), true);
      // Must NOT copy idp.dll or wintb.dll
      assert.equal(fs.existsSync(path.join(dstDir, "idp.dll")), false);
      assert.equal(fs.existsSync(path.join(dstDir, "wintb.dll")), false);
    } finally {
      fs.rmSync(srcDir, { recursive: true, force: true });
      fs.rmSync(dstDir, { recursive: true, force: true });
    }
  });

  it("auto-propagates tools from detected is-*.tmp folders to system32 via interceptor", async () => {
    const tmpBottle = fs.mkdtempSync(
      path.join(os.tmpdir(), "fg-interceptor-tools-")
    );
    const tempDir = path.join(
      tmpBottle,
      "drive_c",
      "users",
      "crossover",
      "AppData",
      "Local",
      "Temp"
    );
    const sys32 = path.join(tmpBottle, "drive_c", "windows", "system32");
    fs.mkdirSync(tempDir, { recursive: true });
    fs.mkdirSync(sys32, { recursive: true });

    const interceptor = startRepackTempInterceptor(tmpBottle);
    try {
      const innoSubDir = path.join(tempDir, "is-XYZ99.tmp");
      fs.mkdirSync(innoSubDir, { recursive: true });
      const dummyBin = Buffer.alloc(2048, 0x90);
      fs.writeFileSync(path.join(innoSubDir, "xtool.exe"), dummyBin);
      fs.writeFileSync(path.join(innoSubDir, "cls-srep_x86.exe"), dummyBin);
      // idp.dll in temp must NEVER be copied to system32
      fs.writeFileSync(path.join(innoSubDir, "idp.dll"), dummyBin);

      // Allow interceptor loop to detect and sync
      await new Promise((resolve) => setTimeout(resolve, 250));

      assert.equal(fs.existsSync(path.join(sys32, "xtool.exe")), true);
      assert.equal(fs.existsSync(path.join(sys32, "srep.exe")), true);
      assert.equal(fs.existsSync(path.join(sys32, "idp.dll")), false);
    } finally {
      interceptor.stop();
      fs.rmSync(tmpBottle, { recursive: true, force: true });
    }
  });
});
