import crypto from "node:crypto";
import type { NxGameRuntimeConfig, SwitchGeneration } from "../../../../types/nxnative.types.js";

export const NXN_MAGIC_HEADER = Buffer.from([
  0x4e, 0x58, 0x4e, 0x5f, 0x50, 0x52, 0x45, 0x53, 0x45, 0x54, 0x01, 0x00,
]);

export const FIRMWARE_REVISIONS = [
  "1.0.0",
  "3.0.0",
  "3.0.1",
  "4.0.0",
  "5.0.0",
  "6.0.0",
  "6.2.0",
  "7.0.0",
  "8.1.0",
  "9.0.0",
  "9.1.0",
  "12.1.0",
  "13.0.0",
  "14.0.0",
  "15.0.0",
  "16.0.0",
  "17.0.0",
  "18.0.0",
  "19.0.0",
  "20.0.0",
  "21.0.0",
];

export const KNOWN_SWITCH_HOSTS = [
  "blueroms.ws",
  "romshq.com",
  "nswpedia.com",
  "nsw2u.",
  "ziperto.",
  "nxbrew.",
  "eggnsemulator.",
  "mediafire.com",
  "drive.google.com",
];

export function parseProdKeysText(text: string): Record<string, Buffer> {
  const keys: Record<string, Buffer> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const idx = rawLine.indexOf("=");
    if (idx < 0) continue;
    const name = rawLine.slice(0, idx).trim().toLowerCase();
    const valStr = rawLine
      .slice(idx + 1)
      .split(/[;#]/)[0]
      .trim();
    if (!name || !valStr || valStr.length % 2 !== 0) continue;
    if (!/^[0-9a-fA-F]+$/.test(valStr)) continue;
    keys[name] = Buffer.from(valStr, "hex");
  }
  return keys;
}

export function inspectProdKeysText(content: string): {
  isValid: boolean;
  keyCount: number;
  highestMasterRev: number;
  firmwareSummary?: string;
  error?: string;
} {
  const keys = parseProdKeysText(content);
  const keyCount = Object.keys(keys).length;
  const headerKey =
    keys.header_key || keys.header_key_00 || keys.nca_header_key;
  if (!headerKey || headerKey.length !== 32) {
    return {
      isValid: false,
      keyCount,
      highestMasterRev: -1,
      error: "header_key ausente ou inválida (esperados 32 bytes).",
    };
  }

  let highestMaster = -1;
  for (const k of Object.keys(keys)) {
    const m = /^master_key_([0-9a-f]{2})$/.exec(k);
    if (m) {
      const rev = Number.parseInt(m[1], 16);
      if (rev > highestMaster) highestMaster = rev;
    }
  }

  const fw =
    highestMaster >= 0 && highestMaster < FIRMWARE_REVISIONS.length
      ? `Firmware até ${FIRMWARE_REVISIONS[highestMaster]} (${keyCount} chaves)`
      : `${keyCount} chaves válidas`;

  return {
    isValid: true,
    keyCount,
    highestMasterRev: highestMaster,
    firmwareSummary: fw,
  };
}

export function deriveNxnPresetKey(): Buffer {
  return Buffer.from(
    crypto.hkdfSync(
      "sha256",
      Buffer.from("NxNative_NxN_Preset_Secret_Key_2026", "utf8"),
      Buffer.from("NxNative_Preset_v1_Salt", "utf8"),
      Buffer.from("NxNative_Preset_Payload_AES256GCM", "utf8"),
      32
    )
  );
}

export function encryptNxnPresetBuffer(
  metadata: { presetName: string; titleId: string; notes?: string },
  payload: Partial<NxGameRuntimeConfig>
): Buffer {
  const metaBuf = Buffer.from(JSON.stringify(metadata), "utf8");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(metaBuf.length, 0);

  const key = deriveNxnPresetKey();
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return Buffer.concat([
    NXN_MAGIC_HEADER,
    lenBuf,
    metaBuf,
    nonce,
    ciphertext,
    tag,
  ]);
}

export function decryptNxnPresetBuffer(data: Buffer): {
  metadata: { presetName?: string; titleId?: string; notes?: string };
  config: Partial<NxGameRuntimeConfig>;
} {
  if (data.length < NXN_MAGIC_HEADER.length + 4 + 28) {
    throw new Error("Arquivo .nxn corrompido ou incompleto.");
  }
  if (!data.subarray(0, NXN_MAGIC_HEADER.length).equals(NXN_MAGIC_HEADER)) {
    throw new Error("Assinatura mágica .nxn inválida.");
  }
  const metaLen = data.readUInt32BE(NXN_MAGIC_HEADER.length);
  const metaStart = NXN_MAGIC_HEADER.length + 4;
  const metaEnd = metaStart + metaLen;
  if (metaEnd >= data.length - 28) {
    throw new Error("Metadados .nxn inválidos.");
  }

  const metadata = JSON.parse(
    data.subarray(metaStart, metaEnd).toString("utf8")
  ) as { presetName?: string; titleId?: string; notes?: string };

  const combined = data.subarray(metaEnd);
  const nonce = combined.subarray(0, 12);
  const tag = combined.subarray(combined.length - 16);
  const ciphertext = combined.subarray(12, combined.length - 16);

  const key = deriveNxnPresetKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, nonce);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  const config = JSON.parse(
    decrypted.toString("utf8")
  ) as Partial<NxGameRuntimeConfig>;

  return { metadata, config };
}

export const KNOWN_WINDOWS_TORRENT_HOSTS = [
  "skidrowcodex.net",
  "skidrow",
  "codex",
  "fitgirl-repacks",
  "dodi-repacks",
  "1337x",
  "steamrip",
  "rutracker",
  "cs.rin.ru",
];

export function isWindowsTorrentSourceUrl(urlString: string): boolean {
  const lower = urlString.trim().toLowerCase();
  return KNOWN_WINDOWS_TORRENT_HOSTS.some((host) => lower.includes(host));
}

export function isLikelySwitchSourceUrl(urlString: string): boolean {
  const lower = urlString.trim().toLowerCase();
  if (isWindowsTorrentSourceUrl(lower)) return false;
  if (lower.startsWith("magnet:")) return true;
  if (KNOWN_SWITCH_HOSTS.some((host) => lower.includes(host))) return true;
  if (
    lower.includes("switch") ||
    lower.includes("/roms") ||
    lower.includes("nsp") ||
    lower.includes("xci")
  ) {
    return !lower.endsWith(".json");
  }
  return false;
}

export function normalizeSwitchTitle(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\.(nsp|xci|nsz|zip|7z)$/i, "")
    .replace(/\[[^\]]+\]/g, "")
    .replace(/\([^)]+\)/g, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

export function classifySwitchGeneration(
  titleId?: string | null,
  headingOrHint?: string | null
): SwitchGeneration {
  const tid = (titleId || "").trim().toUpperCase();
  if (tid.startsWith("0400")) return "switch2";
  const hint = (headingOrHint || "").toLowerCase();
  if (
    hint.includes("switch 2") ||
    hint.includes("switch2") ||
    hint.includes("ns2")
  ) {
    return "switch2";
  }
  return "switch1";
}
