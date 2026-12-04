import crypto from "node:crypto";
import type { ExtensionBundlePayload } from "./extension-types";

export const CERBERUS_EXTENSION_MAGIC = Buffer.from("CEXT", "ascii");
export const CERBERUS_EXTENSION_VERSION = 1;

const INTERNAL_VAULT_SEED =
  "cerberus-launcher::vault::sec-ext-2026::gog-steam-nx-engine";

function getVaultEncryptionKey(): Buffer {
  return crypto
    .createHash("sha256")
    .update(INTERNAL_VAULT_SEED)
    .digest();
}

/**
 * Encrypts an extension payload into a binary .cext bundle
 * Format:
 * [0..3]:   Magic 'CEXT' (4 bytes)
 * [4]:      Version 0x01 (1 byte)
 * [5..16]:  IV (12 bytes)
 * [17..32]: GCM Auth Tag (16 bytes)
 * [33..n]:  AES-256-GCM Ciphertext
 */
export function encryptExtensionBundle(
  payload: ExtensionBundlePayload
): Buffer {
  const jsonStr = JSON.stringify(payload);
  const plaintext = Buffer.from(jsonStr, "utf-8");

  const key = getVaultEncryptionKey();
  const iv = crypto.randomBytes(12);

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return Buffer.concat([
    CERBERUS_EXTENSION_MAGIC,
    Buffer.from([CERBERUS_EXTENSION_VERSION]),
    iv,
    authTag,
    ciphertext,
  ]);
}

/**
 * Decrypts a binary .cext bundle in RAM and returns the parsed payload
 */
export function decryptExtensionBundle(
  bundleBuffer: Buffer
): ExtensionBundlePayload {
  if (bundleBuffer.length < 33) {
    throw new Error("Invalid extension bundle: buffer too small");
  }

  const magic = bundleBuffer.subarray(0, 4);
  if (!magic.equals(CERBERUS_EXTENSION_MAGIC)) {
    throw new Error("Invalid extension bundle: magic header mismatch");
  }

  const version = bundleBuffer.readUInt8(4);
  if (version !== CERBERUS_EXTENSION_VERSION) {
    throw new Error(`Unsupported extension bundle version: ${version}`);
  }

  const iv = bundleBuffer.subarray(5, 17);
  const authTag = bundleBuffer.subarray(17, 33);
  const ciphertext = bundleBuffer.subarray(33);

  const key = getVaultEncryptionKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);

  const jsonStr = decrypted.toString("utf-8");
  return JSON.parse(jsonStr) as ExtensionBundlePayload;
}
