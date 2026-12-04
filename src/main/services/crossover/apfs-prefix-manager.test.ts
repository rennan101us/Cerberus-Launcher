import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ApfsPrefixManager } from "./apfs-prefix-manager.ts";

describe("ApfsPrefixManager template cloning", () => {
  it("creates an atomic template and clones it to a new prefix", async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-apfs-"));
    try {
      const runtimeId = "test-runtime-v1";
      assert.equal(
        await ApfsPrefixManager.hasCompleteTemplate(tmpRoot, runtimeId),
        false
      );

      const first = await ApfsPrefixManager.ensurePrefixTemplate(
        tmpRoot,
        runtimeId,
        async (stagingDir) => {
          await fs.writeFile(
            path.join(stagingDir, "cxbottle.conf"),
            "[Bottle]\n",
            "utf8"
          );
        }
      );
      assert.equal(first.created, true);
      assert.equal(
        await ApfsPrefixManager.hasCompleteTemplate(tmpRoot, runtimeId),
        true
      );

      const targetDir = path.join(tmpRoot, "GameBottle1");
      const cloned = await ApfsPrefixManager.cloneFromTemplate(
        tmpRoot,
        runtimeId,
        targetDir
      );
      assert.equal(cloned.fromTemplate, true);

      const content = await fs.readFile(
        path.join(targetDir, "cxbottle.conf"),
        "utf8"
      );
      assert.equal(content, "[Bottle]\n");
    } finally {
      await fs.rm(tmpRoot, { recursive: true, force: true });
    }
  });
});
