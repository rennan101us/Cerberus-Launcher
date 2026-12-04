import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FrameworkValidationResult } from "./nx-build-helpers-part-2.js";

export function validateFramework(
  frameworkPath: string,
  expectedChain: string | null
): FrameworkValidationResult {
  if (!fs.existsSync(frameworkPath)) {
    return { valid: false, reason: "Framework directory not found" };
  }

  const fwName = path.basename(frameworkPath, ".framework");
  const binaryPath = path.join(frameworkPath, fwName);
  const plistPath = path.join(frameworkPath, "Info.plist");
  const manifestPath = path.join(frameworkPath, "game.manifest.json");

  if (!fs.existsSync(binaryPath)) {
    return { valid: false, reason: `Missing framework binary ${fwName}` };
  }
  if (!fs.existsSync(plistPath)) {
    return { valid: false, reason: "Missing Info.plist" };
  }
  if (!fs.existsSync(manifestPath)) {
    return { valid: false, reason: "Missing game.manifest.json" };
  }

  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
      chain?: string;
    };
    const manifestChain = manifest.chain?.trim().toLowerCase();
    if (expectedChain) {
      const expectedNorm = expectedChain.trim().toLowerCase();
      if (!manifestChain) {
        return {
          valid: false,
          reason: `Framework missing shader chain field (expected ${expectedNorm})`,
        };
      }
      if (manifestChain !== expectedNorm) {
        return {
          valid: false,
          chain: manifestChain,
          reason: `Shader chain mismatch: framework has ${manifestChain}, current dmsh_chain.h requires ${expectedNorm}`,
        };
      }
    }
    return { valid: true, chain: manifestChain };
  } catch (err) {
    return {
      valid: false,
      reason: `Invalid game.manifest.json: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function checkAndroidProfileSupport(
  nx2androidDir: string | null,
  titleId?: string | null
): { supported: boolean; profileName?: string } {
  const cleanTid = titleId?.trim().toUpperCase();
  if (!nx2androidDir || !cleanTid) {
    return { supported: false };
  }

  const candidates = [
    path.join(nx2androidDir, "android.tsv"),
    path.join(nx2androidDir, "porter", "android.tsv"),
    path.join(nx2androidDir, "dm", "android.tsv"),
  ];

  const tsvPath = candidates.find((p) => fs.existsSync(p));
  if (!tsvPath) {
    return { supported: false };
  }

  try {
    const content = fs.readFileSync(tsvPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const cols = line.split("\t");
      const rowTid = cols[0]?.trim().toUpperCase();
      if (rowTid === cleanTid) {
        return {
          supported: true,
          profileName: cols[1]?.trim() || cleanTid,
        };
      }
    }
  } catch {
    return { supported: false };
  }

  return { supported: false };
}

export function findAndroidNdkDirectory(
  nx2aHome?: string | null
): string | null {
  const scanToolchains = (toolchainsDir: string): string | null => {
    if (!fs.existsSync(toolchainsDir)) return null;
    try {
      const dirs = fs
        .readdirSync(toolchainsDir)
        .filter((d) => d.toLowerCase().startsWith("android-ndk"))
        .sort()
        .reverse();
      for (const d of dirs) {
        const full = path.join(toolchainsDir, d);
        if (fs.existsSync(path.join(full, "ndk-build"))) return full;
      }
    } catch {
      // ignore
    }
    return null;
  };

  if (nx2aHome) {
    const found = scanToolchains(path.join(nx2aHome, "toolchains"));
    if (found) return found;
  }

  for (const envVar of [
    process.env.ANDROID_NDK_HOME,
    process.env.ANDROID_NDK_ROOT,
  ]) {
    if (envVar && fs.existsSync(envVar)) return envVar;
  }

  const home = os.homedir();
  const userLegacy = scanToolchains(
    path.join(
      home,
      "Library",
      "Application Support",
      "nx2android",
      "toolchains"
    )
  );
  if (userLegacy) return userLegacy;

  const sdkNdk = path.join(home, "Library", "Android", "sdk", "ndk");
  if (fs.existsSync(sdkNdk)) {
    try {
      const vers = fs.readdirSync(sdkNdk).sort().reverse();
      for (const v of vers) {
        const full = path.join(sdkNdk, v);
        if (fs.existsSync(path.join(full, "ndk-build"))) return full;
      }
    } catch {
      // ignore
    }
  }

  return null;
}

export function findGeneratedApk(searchDirs: string[]): string | null {
  const apks: Array<{ path: string; mtimeMs: number }> = [];
  for (const dir of searchDirs) {
    if (!dir || !fs.existsSync(dir)) continue;
    try {
      for (const entry of fs.readdirSync(dir)) {
        if (entry.startsWith("._") || !entry.toLowerCase().endsWith(".apk")) {
          continue;
        }
        const full = path.join(dir, entry);
        const st = fs.statSync(full);
        if (st.isFile() && st.size > 0) {
          apks.push({ path: full, mtimeMs: st.mtimeMs });
        }
      }
    } catch {
      // ignore
    }
  }
  apks.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return apks[0]?.path ?? null;
}

export function formatPortErrorHint(rawLog: string): string | null {
  const keyMatch = /key_area_key_application_([0-9a-fA-F]+)/.exec(rawLog);
  if (keyMatch) {
    const rev = Number.parseInt(keyMatch[1], 16);
    const keyName = `master_key_${rev.toString(16).padStart(2, "0")}`;
    return `O seu arquivo prod.keys não possui a chave ${keyName} exigida por este jogo. Atualize seu prod.keys com um dump de firmware mais recente nos Ajustes ou no botão acima.`;
  }
  if (
    /missing header_key|header_key/i.test(rawLog) &&
    /prod\.keys/i.test(rawLog)
  ) {
    return "prod.keys inválido ou incompleto. Selecione um arquivo prod.keys válido extraído do console.";
  }
  return null;
}
