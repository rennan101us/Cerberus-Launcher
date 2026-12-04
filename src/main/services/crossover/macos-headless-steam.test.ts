import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  getPendingSteamUpdates,
  parseSteamAppManifest,
} from "./macos-headless-steam.ts";

describe("macos-headless-steam ACF manifest parser", () => {
  it("detects pending update and download progress from appmanifest ACF", () => {
    const acf = `
"AppState"
{
  "appid" "1091500"
  "name" "Cyberpunk 2077"
  "StateFlags" "258"
  "BytesToDownload" "1000000"
  "BytesDownloaded" "450000"
}
`;
    const parsed = parseSteamAppManifest(acf);
    assert.ok(parsed);
    assert.equal(parsed.appId, "1091500");
    assert.equal(parsed.name, "Cyberpunk 2077");
    assert.equal(parsed.updateRequired, true);
    assert.equal(parsed.downloading, true);
    assert.equal(parsed.progressPercent, 45);
  });

  it("scans steamapps directory and returns only games with pending updates", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cerberus-acf-"));
    try {
      fs.writeFileSync(
        path.join(tmpDir, "appmanifest_100.acf"),
        `"AppState" { "appid" "100" "name" "ReadyGame" "StateFlags" "4" }`
      );
      fs.writeFileSync(
        path.join(tmpDir, "appmanifest_200.acf"),
        `"AppState" { "appid" "200" "name" "NeedsUpdate" "StateFlags" "6" "BytesToDownload" "2000" "BytesDownloaded" "1000" }`
      );

      const updates = getPendingSteamUpdates(tmpDir);
      assert.equal(updates.length, 1);
      assert.equal(updates[0].appId, "200");
      assert.equal(updates[0].updateRequired, true);
      assert.equal(updates[0].progressPercent, 50);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
