import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildSilentInstallerArgs,
  computeInstallerProgressPercent,
  parseUnarcProgressPercent,
  toWineWindowsPath,
} from "./installer-silent-args.js";

describe("installer-silent-args", () => {
  it("builds silent args for Inno Setup and NSIS", () => {
    assert.deepEqual(buildSilentInstallerArgs("inno", "Z:\\Games\\007"), [
      "/VERYSILENT",
      "/SUPPRESSMSGBOXES",
      "/NORESTART",
      "/SP-",
      "/DIR=Z:\\Games\\007",
    ]);
    assert.deepEqual(buildSilentInstallerArgs("nsis", "Z:\\Games\\007"), [
      "/S",
      "/D=Z:\\Games\\007",
    ]);
    assert.deepEqual(buildSilentInstallerArgs("unknown", "Z:\\Games\\007"), []);
  });

  it("parses unarc PROGRESS lines and clamps progress 0..99", () => {
    assert.equal(parseUnarcProgressPercent("PROGRESS: 42.7%"), 42.7);
    assert.equal(parseUnarcProgressPercent("ERROR: bad crc"), null);
    assert.equal(computeInstallerProgressPercent(0, 1000), 0);
    assert.equal(computeInstallerProgressPercent(500, 1000), 50);
    assert.equal(computeInstallerProgressPercent(2000, 1000), 99);
  });

  it("converts unix paths to Wine Z: paths", () => {
    assert.equal(toWineWindowsPath("/Volumes/SSD/Games"), "Z:\\Volumes\\SSD\\Games");
  });
});
