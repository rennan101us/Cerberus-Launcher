import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import type { NxGameModItem, NxGamePreset, NxGameRuntimeConfig } from "@types";
import { AppLogHub } from "@main/services/app-log-hub";
import { NxPathsService } from "../nx-paths";
import { NXN_MAGIC_HEADER, createDefaultRuntimeConfig } from "./default-runtime-config";
import { NxRuntimeConfigServiceLayer7 } from "./nx-runtime-config-layer-7";

export class NxRuntimeConfigServiceLayer8 extends NxRuntimeConfigServiceLayer7 {
  public static encryptNxnPreset(
    preset: NxGamePreset,
    gameName?: string
  ): Buffer {
    const meta = {
      presetName: preset.name,
      titleId: preset.titleId || undefined,
      gameName: gameName || undefined,
      appVersion: "2.3.0",
      createdAt: Date.now() / 1000,
      notes: preset.notes || undefined,
    };
    const metaBuf = Buffer.from(JSON.stringify(meta), "utf8");
    const metaLenBuf = Buffer.alloc(4);
    metaLenBuf.writeUInt32BE(metaBuf.length, 0);

    const payloadBuf = Buffer.from(JSON.stringify(preset.config), "utf8");
    const key = this.derivePresetKey();
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
    const encrypted = Buffer.concat([
      cipher.update(payloadBuf),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();

    // CryptoKit AES.GCM.SealedBox.combined = nonce (12) + ciphertext + tag (16)
    return Buffer.concat([
      NXN_MAGIC_HEADER,
      metaLenBuf,
      metaBuf,
      nonce,
      encrypted,
      tag,
    ]);
  }

  public static decryptNxnPreset(data: Buffer): {
    name: string;
    titleId: string | null;
    notes?: string;
    config: NxGameRuntimeConfig;
  } {
    if (data.length < NXN_MAGIC_HEADER.length + 4 + 29) {
      throw new Error("Cabeçalho .nxn inválido ou corrompido.");
    }
    if (!data.subarray(0, NXN_MAGIC_HEADER.length).equals(NXN_MAGIC_HEADER)) {
      throw new Error("Assinatura mágica .nxn inválida.");
    }
    const metaLen = data.readUInt32BE(NXN_MAGIC_HEADER.length);
    const metaStart = NXN_MAGIC_HEADER.length + 4;
    const metaEnd = metaStart + metaLen;
    if (metaEnd >= data.length) {
      throw new Error("Metadados .nxn inválidos.");
    }

    const meta = JSON.parse(
      data.subarray(metaStart, metaEnd).toString("utf8")
    ) as {
      presetName?: string;
      titleId?: string;
      notes?: string;
    };

    const combined = data.subarray(metaEnd);
    const nonce = combined.subarray(0, 12);
    const tag = combined.subarray(combined.length - 16);
    const ciphertext = combined.subarray(12, combined.length - 16);

    const key = this.derivePresetKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, nonce);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    const parsedConfig = JSON.parse(
      decrypted.toString("utf8")
    ) as Partial<NxGameRuntimeConfig>;

    const isOot = this.isOotGame(meta.titleId, undefined);
    return {
      name: meta.presetName || "Preset Importado",
      titleId: meta.titleId || null,
      notes: meta.notes,
      config: { ...createDefaultRuntimeConfig(isOot), ...parsedConfig },
    };
  }

  public static async listPresets(
    titleId: string,
    gameTitle?: string
  ): Promise<NxGamePreset[]> {
    const builtIn = this.getBuiltInPresets(titleId, gameTitle);
    const appSupport = await NxPathsService.getAppSupportDirectory();
    const dir = path.join(appSupport, "presets", titleId.toUpperCase());
    if (!fs.existsSync(dir)) return builtIn;

    const userPresets: NxGamePreset[] = [];
    for (const file of fs.readdirSync(dir)) {
      if (!file.toLowerCase().endsWith(".nxn")) continue;
      try {
        const data = fs.readFileSync(path.join(dir, file));
        const decoded = this.decryptNxnPreset(data);
        userPresets.push({
          id: `user_${file}`,
          name: decoded.name,
          titleId: decoded.titleId || titleId,
          isBuiltIn: false,
          config: decoded.config,
          createdAt: new Date().toISOString(),
          notes: decoded.notes,
        });
      } catch {
        // skip unreadable preset
      }
    }

    return [
      ...builtIn,
      ...userPresets.sort((a, b) => a.name.localeCompare(b.name)),
    ];
  }

  public static async saveCustomPreset(
    titleId: string,
    name: string,
    config: NxGameRuntimeConfig,
    gameTitle?: string
  ): Promise<NxGamePreset> {
    const cleanName = name.replace(/\.nxn$/i, "").trim();
    const appSupport = await NxPathsService.getAppSupportDirectory();
    const dir = path.join(appSupport, "presets", titleId.toUpperCase());
    fs.mkdirSync(dir, { recursive: true });

    const safeFile = `${cleanName.replace(/[/\\?%*:|"<>]/g, "_")}.nxn`;
    const preset: NxGamePreset = {
      id: `user_${safeFile}`,
      name: cleanName,
      titleId: titleId.toUpperCase(),
      isBuiltIn: false,
      config,
      createdAt: new Date().toISOString(),
    };
    const encrypted = this.encryptNxnPreset(preset, gameTitle);
    fs.writeFileSync(path.join(dir, safeFile), encrypted);
    return preset;
  }

  public static async deleteCustomPreset(
    titleId: string,
    presetName: string
  ): Promise<boolean> {
    const appSupport = await NxPathsService.getAppSupportDirectory();
    const cleanName = presetName.replace(/\.nxn$/i, "").trim();
    const safeFile = `${cleanName.replace(/[/\\?%*:|"<>]/g, "_")}.nxn`;
    const target = path.join(
      appSupport,
      "presets",
      titleId.toUpperCase(),
      safeFile
    );
    if (fs.existsSync(target)) {
      fs.rmSync(target, { force: true });
      return true;
    }
    return false;
  }

  public static async exportPresetToFile(
    preset: NxGamePreset,
    destPath: string,
    gameTitle?: string
  ): Promise<string> {
    const finalPath = destPath.toLowerCase().endsWith(".nxn")
      ? destPath
      : `${destPath}.nxn`;
    fs.writeFileSync(finalPath, this.encryptNxnPreset(preset, gameTitle));
    return finalPath;
  }

  public static async importPresetFromFile(
    titleId: string,
    filePath: string,
    gameTitle?: string
  ): Promise<NxGamePreset> {
    const decoded = this.decryptNxnPreset(fs.readFileSync(filePath));
    return this.saveCustomPreset(
      titleId,
      decoded.name,
      decoded.config,
      gameTitle
    );
  }

  public static async installMod(
    titleId: string,
    sourcePath: string
  ): Promise<NxGameModItem[]> {
    const targetParent = await this.getModsDirectory(titleId);
    const ext = path.extname(sourcePath).toLowerCase();
    const baseName = path.basename(sourcePath, ext).trim().replace(/\//g, "-");
    const destDir = path.join(targetParent, baseName);

    if (fs.existsSync(destDir)) {
      fs.rmSync(destDir, { recursive: true, force: true });
    }

    if (ext === ".zip") {
      fs.mkdirSync(destDir, { recursive: true });
      execFileSync("/usr/bin/unzip", ["-q", "-o", sourcePath, "-d", destDir], {
        timeout: 15000,
      });
    } else if (fs.statSync(sourcePath).isDirectory()) {
      fs.cpSync(sourcePath, destDir, { recursive: true });
    } else {
      throw new Error("Selecione um arquivo .zip ou uma pasta de mod válida.");
    }

    AppLogHub.success(
      "nxnative",
      `Mod "${baseName}" instalado para ${titleId}.`
    );
    return this.discoverMods(titleId);
  }

  public static async toggleMod(
    titleId: string,
    folderPath: string
  ): Promise<NxGameModItem[]> {
    const parent = path.dirname(folderPath);
    const name = path.basename(folderPath);
    const isDisabled = name.endsWith(".disabled");
    const nextName = isDisabled ? name.slice(0, -9) : `${name}.disabled`;
    fs.renameSync(folderPath, path.join(parent, nextName));
    return this.discoverMods(titleId);
  }
}
