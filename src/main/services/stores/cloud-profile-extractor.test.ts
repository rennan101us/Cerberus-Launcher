import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildGeForceNowProfileScript,
  buildLunaProfileScript,
  buildXboxProfileScript,
  isGenericCloudAccountName,
  sanitizeDetectedAccountName,
} from "./cloud-profile-extractor.ts";

describe("cloud-profile-extractor", () => {
  it("identifies generic placeholder account names per provider", () => {
    assert.equal(isGenericCloudAccountName("geforce_now", "NVIDIA GeForce NOW"), true);
    assert.equal(isGenericCloudAccountName("geforce_now", "RennanGFN"), false);

    assert.equal(isGenericCloudAccountName("xbox", "Xbox User"), true);
    assert.equal(isGenericCloudAccountName("xbox", "Xbox Cloud"), true);
    assert.equal(isGenericCloudAccountName("xbox", "MasterChief117"), false);

    assert.equal(isGenericCloudAccountName("luna", "Amazon Luna Gamer"), true);
    assert.equal(isGenericCloudAccountName("luna", "Amazon Prime Gaming"), true);
    assert.equal(isGenericCloudAccountName("luna", "RennanPrime"), false);
  });

  it("sanitizes prefixes and rejects login button labels", () => {
    assert.equal(sanitizeDetectedAccountName("Hello, Rennan"), "Rennan");
    assert.equal(sanitizeDetectedAccountName("Olá, Rennan"), "Rennan");
    assert.equal(
      sanitizeDetectedAccountName("Account manager for MasterChief"),
      "MasterChief"
    );
    assert.equal(
      sanitizeDetectedAccountName("Gerenciador de conta para PlayerOne"),
      "PlayerOne"
    );
    assert.equal(sanitizeDetectedAccountName("Rennan (Account)"), "Rennan");
    assert.equal(sanitizeDetectedAccountName("Sign in"), null);
    assert.equal(sanitizeDetectedAccountName("Fazer login"), null);
    assert.equal(sanitizeDetectedAccountName("Entrar"), null);
    assert.equal(sanitizeDetectedAccountName("https://example.com"), null);
    assert.equal(sanitizeDetectedAccountName(" "), null);
  });

  it("builds valid executable JS snippets for all three providers", () => {
    for (const script of [
      buildGeForceNowProfileScript(),
      buildXboxProfileScript(),
      buildLunaProfileScript(),
    ]) {
      assert.doesNotThrow(() => new Function(script));
    }
  });
});
