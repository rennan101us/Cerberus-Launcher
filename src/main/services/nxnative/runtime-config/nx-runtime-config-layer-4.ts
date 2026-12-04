import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { NxGameModItem } from "@types";
import { NxPathsService } from "../nx-paths";
import { BASE_MANAGED_ENV_KEYS, KNOWN_ASSET_EXTS, KNOWN_ROMFS_DIRS, OOT_MANAGED_ENV_KEYS } from "./default-runtime-config";
import { NxRuntimeConfigServiceLayer3 } from "./nx-runtime-config-layer-3";

export class NxRuntimeConfigServiceLayer4 extends NxRuntimeConfigServiceLayer3 {
  public static mergeEnvFileText(
    existing: string | null,
    entries: Record<string, string>,
    isOot: boolean
  ): string {
    const frameGenEnabled = entries.DM_FRAMEGEN === "1";
    const preserved: string[] = [];
    if (existing) {
      for (const rawLine of existing.split(/\r?\n/)) {
        const trimmed = rawLine.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const eqIdx = trimmed.indexOf("=");
        const key = (eqIdx >= 0 ? trimmed.slice(0, eqIdx) : trimmed).trim();
        const val = eqIdx >= 0 ? trimmed.slice(eqIdx + 1).trim() : "";

        // Never allow CloudDocs / iCloud paths in DM_SAVE, DM_PSO_ARCHIVE or DM_PSO_USER
        // because dmhost mmaps Metal PSO archives relative to dirname(DM_SAVE).
        if (
          (key === "DM_SAVE" ||
            key === "DM_PSO_ARCHIVE" ||
            key === "DM_PSO_USER") &&
          this.isCloudDocsPath(val)
        ) {
          continue;
        }

        // Prevent stale framegen/present-link overrides when framegen is off
        if (
          !frameGenEnabled &&
          (key === "DM_FRAMEGEN_MAXK" || key === "DM_PRESENT_LINK")
        ) {
          continue;
        }

        const isManaged =
          BASE_MANAGED_ENV_KEYS.has(key) ||
          (isOot && OOT_MANAGED_ENV_KEYS.has(key)) ||
          (!isOot && (key === "DM_RES_PRESET" || key === "DM_UPSCALER")) ||
          key in entries;
        if (isManaged) continue;

        if (key === "DM_TEX_RELEASE" && (val === "1" || val === "2")) {
          preserved.push("DM_TEX_RELEASE=0");
          continue;
        }

        preserved.push(trimmed);
      }
    }

    const lines = ["# nxnative runtime configuration (Cerberus.app)"];
    for (const [k, v] of Object.entries(entries)) {
      lines.push(`${k}=${v}`);
    }
    for (const p of preserved) lines.push(p);
    return `${lines.join("\n")}\n`;
  }

  public static async getModsDirectory(titleId: string): Promise<string> {
    const appSupport = await NxPathsService.getAppSupportDirectory();
    const dir = path.join(appSupport, titleId.toUpperCase(), "mods");
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  protected static findRomfsFolder(
    dir: string,
    titleId: string,
    depth = 0
  ): string | null {
    if (depth > 2 || !fs.existsSync(dir)) return null;
    const up = titleId.toUpperCase();
    const lo = titleId.toLowerCase();

    const directCandidates = [
      path.join(dir, "romfs"),
      path.join(dir, "atmosphere", "contents", up, "romfs"),
      path.join(dir, "atmosphere", "contents", lo, "romfs"),
      path.join(dir, "contents", up, "romfs"),
      path.join(dir, "contents", lo, "romfs"),
    ];
    for (const c of directCandidates) {
      if (fs.existsSync(c) && fs.statSync(c).isDirectory()) return c;
    }

    let entries: string[];
    try {
      entries = fs.readdirSync(dir).filter((e) => !e.startsWith("."));
    } catch {
      return null;
    }

    const hasKnownDir = entries.some((e) =>
      KNOWN_ROMFS_DIRS.has(e.toLowerCase())
    );
    const hasAssetExt = entries.some((e) =>
      KNOWN_ASSET_EXTS.has(path.extname(e).toLowerCase())
    );
    const codeOnly =
      entries.length > 0 &&
      entries.every((e) =>
        ["exefs", "patches", "main.npdm", "subsdk"].includes(e.toLowerCase())
      );
    if ((hasKnownDir || hasAssetExt) && !codeOnly) return dir;

    for (const entry of entries) {
      const child = path.join(dir, entry);
      if (fs.existsSync(child) && fs.statSync(child).isDirectory()) {
        const found = this.findRomfsFolder(child, titleId, depth + 1);
        if (found) return found;
      }
    }
    return null;
  }

  protected static hasExefsFolder(dir: string, titleId: string): boolean {
    const up = titleId.toUpperCase();
    const lo = titleId.toLowerCase();
    const candidates = [
      path.join(dir, "exefs"),
      path.join(dir, "atmosphere", "contents", up, "exefs"),
      path.join(dir, "atmosphere", "contents", lo, "exefs"),
      path.join(dir, "contents", up, "exefs"),
      path.join(dir, "contents", lo, "exefs"),
      path.join(dir, "patches"),
    ];
    return candidates.some(
      (c) => fs.existsSync(c) && fs.statSync(c).isDirectory()
    );
  }

  public static async discoverMods(
    titleId: string,
    appPath?: string | null
  ): Promise<NxGameModItem[]> {
    const up = titleId.toUpperCase();
    const lo = titleId.toLowerCase();
    const primary = await this.getModsDirectory(up);
    const home = os.homedir();
    const searchDirs = Array.from(
      new Set(
        [
          primary,
          path.join(home, "Documents", "games", up, "mods"),
          path.join(home, "Documents", "games", lo, "mods"),
          path.join(
            home,
            "Library",
            "Application Support",
            "nxnative",
            up,
            "mods"
          ),
          appPath ? path.join(appPath, "Contents", "Resources", "mods") : "",
        ].filter(Boolean)
      )
    );

    const results: NxGameModItem[] = [];
    const seen = new Set<string>();

    for (const dir of searchDirs) {
      if (!fs.existsSync(dir)) continue;
      for (const rawName of fs.readdirSync(dir)) {
        if (rawName.startsWith(".")) continue;
        const full = path.join(dir, rawName);
        if (!fs.statSync(full).isDirectory()) continue;

        const isDisabled = rawName.endsWith(".disabled");
        const cleanId = isDisabled ? rawName.slice(0, -9) : rawName;
        if (seen.has(cleanId)) continue;
        seen.add(cleanId);

        const resolvedRomfsPath = this.findRomfsFolder(full, up);
        const hasCodePatches = this.hasExefsFolder(full, up);
        results.push({
          id: cleanId,
          name: cleanId.replace(/_/g, " "),
          folderPath: full,
          isEnabled: !isDisabled,
          hasCodePatches,
          hasAssetPatches: Boolean(resolvedRomfsPath),
          resolvedRomfsPath,
        });
      }
    }

    return results.sort((a, b) => a.name.localeCompare(b.name));
  }

  public static async buildRomfsOverlayString(
    titleId: string,
    appPath?: string | null
  ): Promise<string | null> {
    const mods = await this.discoverMods(titleId, appPath);
    const paths: string[] = [];
    for (const mod of mods) {
      if (mod.isEnabled && mod.resolvedRomfsPath) {
        const p = path.resolve(mod.resolvedRomfsPath);
        if (!paths.includes(p)) paths.push(p);
      }
    }
    if (appPath) {
      const bundleOverlay = path.join(
        appPath,
        "Contents",
        "Resources",
        "romfs_overlay"
      );
      if (
        fs.existsSync(bundleOverlay) &&
        fs.statSync(bundleOverlay).isDirectory()
      ) {
        const p = path.resolve(bundleOverlay);
        if (!paths.includes(p)) paths.push(p);
      }
    }
    return paths.length > 0 ? paths.join(":") : null;
  }
}
