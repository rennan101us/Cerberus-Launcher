import test from "node:test";
import assert from "node:assert/strict";
import { CuratedCatalogFixProvider, CustomZipFixProvider } from "./fix-provider.js";

test("CuratedCatalogFixProvider identifies handle capability correctly", () => {
  const provider = new CuratedCatalogFixProvider();
  assert.equal(provider.id, "curated");
  assert.equal(provider.canHandle({}), true);
  assert.equal(provider.canHandle({ fixId: "spacewar-generic-coop" }), true);
  assert.equal(provider.canHandle({ zipPath: "/tmp/fix.zip" }), false);
});

test("CustomZipFixProvider identifies handle capability correctly", () => {
  const provider = new CustomZipFixProvider();
  assert.equal(provider.id, "custom_zip");
  assert.equal(provider.canHandle({}), false);
  assert.equal(provider.canHandle({ zipPath: "/tmp/fix.zip" }), true);
});
