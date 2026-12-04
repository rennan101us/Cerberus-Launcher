import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TorrentCacheManager } from "./torrent-cache-manager.js";

test("evicts oldest cached files via LRU when exceeding cache limit", () => {
  const tmpDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "cerberus-music-cache-")
  );
  try {
    const mgr = new TorrentCacheManager(tmpDir, 256);
    // Override limit to 200 bytes for deterministic test
    (mgr as unknown as { limitBytes: number }).limitBytes = 200;

    const f1 = path.join(tmpDir, "track1.flac");
    const f2 = path.join(tmpDir, "track2.flac");
    const f3 = path.join(tmpDir, "track3.flac");
    fs.writeFileSync(f1, Buffer.alloc(120, 1));
    fs.writeFileSync(f2, Buffer.alloc(120, 2));
    fs.writeFileSync(f3, Buffer.alloc(90, 3));

    const now = Date.now();
    fs.utimesSync(f1, (now - 3000) / 1000, (now - 3000) / 1000);
    fs.utimesSync(f2, (now - 2000) / 1000, (now - 2000) / 1000);
    fs.utimesSync(f3, (now - 1000) / 1000, (now - 1000) / 1000);

    const freed = mgr.enforceLimit(f3);
    assert.ok(freed >= 120);
    assert.equal(fs.existsSync(f1), false);
    assert.equal(fs.existsSync(f3), true);

    const cleared = mgr.clearCache();
    assert.ok(cleared > 0);
    assert.equal(mgr.getStats().fileCount, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
