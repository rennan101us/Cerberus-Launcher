import { describe, it } from "node:test";
import assert from "node:assert";
import {
  encryptExtensionBundle,
  decryptExtensionBundle,
  CERBERUS_EXTENSION_MAGIC,
  CERBERUS_EXTENSION_VERSION,
} from "./extension-crypto.js";
import type { ExtensionBundlePayload } from "./extension-types.js";

describe("ExtensionCrypto AES-256-GCM Vault", () => {
  const samplePayload: ExtensionBundlePayload = {
    manifest: {
      id: "test-feed",
      name: "Test Feed Provider",
      version: "1.0.0",
      type: "feed",
      description: "Encrypted test scraper feed",
      author: "Cerberus Team",
    },
    code: `
      exports.getFeed = async (ctx) => {
        return [{ title: "Game A", cleanTitle: "Game A", link: "https://example.com/a" }];
      };
    `,
  };

  it("should encrypt and decrypt a valid bundle with identical payload", () => {
    const encrypted = encryptExtensionBundle(samplePayload);
    assert.ok(Buffer.isBuffer(encrypted));
    assert.ok(encrypted.length > 33);

    // Verify magic header and version
    assert.deepStrictEqual(
      encrypted.subarray(0, 4),
      CERBERUS_EXTENSION_MAGIC
    );
    assert.strictEqual(encrypted.readUInt8(4), CERBERUS_EXTENSION_VERSION);

    // Decrypt in RAM
    const decrypted = decryptExtensionBundle(encrypted);
    assert.strictEqual(decrypted.manifest.id, samplePayload.manifest.id);
    assert.strictEqual(decrypted.manifest.name, samplePayload.manifest.name);
    assert.strictEqual(decrypted.manifest.type, samplePayload.manifest.type);
    assert.strictEqual(decrypted.code.trim(), samplePayload.code.trim());
  });

  it("should reject corrupted bundles or invalid magic header", () => {
    const encrypted = encryptExtensionBundle(samplePayload);
    // Tamper with magic bytes
    encrypted[0] = 0x58; // 'X' instead of 'C'

    assert.throws(
      () => decryptExtensionBundle(encrypted),
      /magic header mismatch/i
    );
  });

  it("should reject tampered ciphertext with auth tag failure", () => {
    const encrypted = encryptExtensionBundle(samplePayload);
    // Tamper with ciphertext at the end
    encrypted[encrypted.length - 1] ^= 0xff;

    assert.throws(
      () => decryptExtensionBundle(encrypted),
      /Unsupported state or unable to authenticate data|bad decrypt/i
    );
  });
});
