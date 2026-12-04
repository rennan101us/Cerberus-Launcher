import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  listFitGirlBinArchives,
  patchClsGlobalNamespace,
  patchIniPlaceholders,
  prepareFitGirlPostExtractScripts,
  sanitizeFitGirlDestName,
} from "./wine-native-helpers.js";

describe("wine-native-extractor", () => {
  it("sanitizes destination folder names to ANSI-safe strings", () => {
    assert.equal(
      sanitizeFitGirlDestName("Cyberpunk 2077: [FitGirl Repack]™"),
      "Cyberpunk 2077 [FitGirl Repack]"
    );
    assert.equal(sanitizeFitGirlDestName("   "), "FitGirlGame");
  });

  it("lists fg-*.bin archives in numeric order", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-bins-"));
    try {
      fs.writeFileSync(path.join(dir, "fg-10.bin"), "");
      fs.writeFileSync(path.join(dir, "fg-02.bin"), "");
      fs.writeFileSync(path.join(dir, "fg-01.bin"), "");
      fs.writeFileSync(path.join(dir, "setup.exe"), "");

      const archives = listFitGirlBinArchives(dir).map((p) => path.basename(p));
      assert.deepEqual(archives, ["fg-01.bin", "fg-02.bin", "fg-10.bin"]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("patches Inno Setup placeholders in .ini files", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-ini-"));
    try {
      const iniPath = path.join(dir, "CLS.ini");
      fs.writeFileSync(
        iniPath,
        "[srep]\nTempPath={app}\nSrc={src}\nTmp={tmp}\n",
        "utf8"
      );

      const count = patchIniPlaceholders(
        dir,
        "C:\\_fg_inst",
        "C:\\Games\\Test\\.fgtmp\\tmp"
      );
      assert.equal(count, 1);
      const updated = fs.readFileSync(iniPath, "utf8");
      assert.equal(
        updated,
        "[srep]\nTempPath=C:\\Games\\Test\\.fgtmp\\tmp\nSrc=C:\\_fg_inst\nTmp=C:\\Games\\Test\\.fgtmp\\tmp\n"
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("blanks Global\\ namespace in cls helper when companion DLL lacks Global\\", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-cls-"));
    try {
      fs.writeFileSync(
        path.join(dir, "CLS-srep.dll"),
        Buffer.from("Read_MapFile_CLS-srep00", "ascii")
      );
      fs.writeFileSync(
        path.join(dir, "cls-srep_x64.exe"),
        Buffer.from("Global\\Read_MapFile_CLS-srep00", "ascii")
      );

      const patched = patchClsGlobalNamespace(dir);
      assert.equal(patched, 1);

      const helperBuf = fs.readFileSync(path.join(dir, "cls-srep_x64.exe"));
      assert.equal(helperBuf.includes(Buffer.from("Global\\", "ascii")), false);
      assert.equal(helperBuf[0], 0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("replaces fgrplc and caps memory/thread expressions in arc.ini and CLS.ini without corrupting suffixes", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-safe-ini-"));
    try {
      const arcPath = path.join(dir, "arc.ini");
      const clsPath = path.join(dir, "CLS.ini");
      fs.writeFileSync(
        arcPath,
        "unpackcmd = xtool.exe decode -t100p - - <stdin> <stdout>\nunpackcmd = bzip3.exe -dc -j fgrplc - - <stdin> <stdout>\n",
        "utf8"
      );
      fs.writeFileSync(
        clsPath,
        "[Srep]\nMemory=60%-2048m\nTempPath={app}\n[magic2]\nMaxThreadsUsage=100%\nMaxMemoryUsage=75%-10m\n",
        "utf8"
      );

      const count = patchIniPlaceholders(
        dir,
        "C:\\_fg_inst",
        "C:\\Games\\007\\.fgtmp\\tmp"
      );
      assert.equal(count, 2);
      assert.equal(
        fs.readFileSync(arcPath, "utf8"),
        "unpackcmd = xtool.exe decode -t2 - - <stdin> <stdout>\nunpackcmd = bzip3.exe -dc -j 2 - - <stdin> <stdout>\n"
      );
      assert.equal(
        fs.readFileSync(clsPath, "utf8"),
        "[Srep]\nMemory=512m\nTempPath=C:\\Games\\007\\.fgtmp\\tmp\n[magic2]\nMaxThreadsUsage=50%\nMaxMemoryUsage=512m\n"
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("prepares FitGirl post-extract work/work batch scripts in build-before-wait order", () => {
    const destDir = fs.mkdtempSync(path.join(os.tmpdir(), "fg-post-"));
    try {
      const inner = path.join(destDir, "work", "work");
      fs.mkdirSync(inner, { recursive: true });
      fs.writeFileSync(
        path.join(inner, "w01.bat"),
        '"fitgirl2-path\\work\\xx.exe" a b\n',
        "utf8"
      );
      fs.writeFileSync(
        path.join(inner, "build02.bat"),
        '"fitgirl2-path\\work\\run.exe"\n',
        "utf8"
      );
      fs.writeFileSync(
        path.join(inner, "build01.bat"),
        '"fitgirl2-path\\work\\run.exe"\n',
        "utf8"
      );

      const prep = prepareFitGirlPostExtractScripts(destDir, "C:\\Games\\007");
      assert.ok(prep);
      assert.deepEqual(prep.scriptsWin, [
        "C:\\Games\\007\\work\\work\\build01.bat",
        "C:\\Games\\007\\work\\work\\build02.bat",
        "C:\\Games\\007\\work\\work\\w01.bat",
      ]);
      assert.match(
        fs.readFileSync(path.join(inner, "build01.bat"), "utf8"),
        /C:\\Games\\007\\work\\work\\run\.exe/
      );
    } finally {
      fs.rmSync(destDir, { recursive: true, force: true });
    }
  });
});
