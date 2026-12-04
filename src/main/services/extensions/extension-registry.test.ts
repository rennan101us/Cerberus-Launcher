import { describe, it, before } from "node:test";
import assert from "node:assert";
import path from "node:path";
import fs from "node:fs";
import { ExtensionRegistry } from "./extension-registry.js";

describe("ExtensionRegistry Bundled Vault Loading", () => {
  before(async () => {
    // Manually load the bundled .cext files from resources/extensions
    const extensionsDir = path.resolve(process.cwd(), "resources", "extensions");
    if (fs.existsSync(extensionsDir)) {
      const files = await fs.promises.readdir(extensionsDir);
      for (const file of files) {
        if (file.endsWith(".cext")) {
          await ExtensionRegistry.loadExtensionFile(
            path.join(extensionsDir, file)
          );
        }
      }
    }
  });

  it("should have loaded all encrypted bundles into RAM", () => {
    assert.strictEqual(ExtensionRegistry.hasExtension("dodi-feed"), true);
    assert.strictEqual(ExtensionRegistry.hasExtension("skidrow-feed"), true);
    assert.strictEqual(ExtensionRegistry.hasExtension("skidrow-scraper"), true);
    assert.strictEqual(ExtensionRegistry.hasExtension("reset-rw"), true);
  });

  it("should expose valid manifests for all installed extensions", () => {
    const installed = ExtensionRegistry.getInstalledExtensions();
    assert.ok(installed.length >= 4);

    const dodi = installed.find((e) => e.id === "dodi-feed");
    assert.ok(dodi);
    assert.strictEqual(dodi?.type, "feed");
    assert.strictEqual(dodi?.version, "1.0.0");

    const reset = installed.find((e) => e.id === "reset-rw");
    assert.ok(reset);
    assert.strictEqual(reset?.type, "action");
  });
});
