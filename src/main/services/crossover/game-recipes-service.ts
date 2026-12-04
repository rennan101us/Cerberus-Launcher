import fs from "node:fs/promises";
import path from "node:path";

export interface IniPatchResult {
  changed: boolean;
  addedKeys: string[];
  backupPath?: string;
}

export interface GameRecipePreset {
  id: string;
  name: string;
  description: string;
  registryEntries?: Array<{
    key: string;
    valueName: string;
    type: "REG_SZ" | "REG_DWORD";
    data: string;
  }>;
}

export const BUILTIN_RECIPES: GameRecipePreset[] = [
  {
    id: "sdl-controller-fix",
    name: "Controle SDL (WineBus)",
    description:
      "Ativa SDL e desativa hidraw no WineBus para controles Xbox/DualSense.",
    registryEntries: [
      {
        key: "HKEY_LOCAL_MACHINE\\System\\CurrentControlSet\\Services\\WineBus",
        valueName: "Enable SDL",
        type: "REG_DWORD",
        data: "1",
      },
      {
        key: "HKEY_LOCAL_MACHINE\\System\\CurrentControlSet\\Services\\WineBus",
        valueName: "DisableHidraw",
        type: "REG_DWORD",
        data: "1",
      },
    ],
  },
  {
    id: "opengl-fullscreen-fix",
    name: "Correção Tela Preta OpenGL",
    description:
      "Desativa captura exclusiva de display em jogos OpenGL no macOS.",
    registryEntries: [
      {
        key: "HKEY_CURRENT_USER\\Software\\Wine\\Mac Driver",
        valueName: "CaptureDisplaysForFullscreen",
        type: "REG_SZ",
        data: "N",
      },
    ],
  },
];

export class GameRecipesService {
  /**
   * Adds only missing keys to a UTF-8 INI file, preserving existing user values
   * and creating a byte-for-byte backup beside the file before modifying it.
   */
  public static async applyMissingIniKeys(
    iniPath: string,
    section: string,
    entries: Record<string, string>
  ): Promise<IniPatchResult> {
    let original = "";
    let existed = false;
    try {
      original = await fs.readFile(iniPath, "utf8");
      existed = true;
    } catch {
      await fs.mkdir(path.dirname(iniPath), { recursive: true });
    }

    const lines = original ? original.split(/\r?\n/) : [];
    const sectionHeader = `[${section}]`;
    const sectionIdx = lines.findIndex(
      (l) => l.trim().toLowerCase() === sectionHeader.toLowerCase()
    );

    const existingKeys = new Set<string>();
    let insertAt = lines.length;

    if (sectionIdx >= 0) {
      let i = sectionIdx + 1;
      while (i < lines.length && !lines[i].trim().startsWith("[")) {
        const eq = lines[i].indexOf("=");
        if (
          eq > 0 &&
          !lines[i].trim().startsWith(";") &&
          !lines[i].trim().startsWith("#")
        ) {
          existingKeys.add(lines[i].slice(0, eq).trim().toLowerCase());
        }
        i++;
      }
      insertAt = i;
    }

    const addedKeys: string[] = [];
    const toInsert: string[] = [];
    for (const [k, v] of Object.entries(entries)) {
      if (!existingKeys.has(k.toLowerCase())) {
        addedKeys.push(k);
        toInsert.push(`${k}=${v}`);
      }
    }

    if (addedKeys.length === 0) {
      return { changed: false, addedKeys: [] };
    }

    let backupPath: string | undefined;
    if (existed) {
      backupPath = `${iniPath}.cerberus.bak`;
      await fs.copyFile(iniPath, backupPath);
    }

    if (sectionIdx < 0) {
      if (lines.length > 0 && lines[lines.length - 1].trim() !== "") {
        lines.push("");
      }
      lines.push(sectionHeader, ...toInsert);
    } else {
      lines.splice(insertAt, 0, ...toInsert);
    }

    await fs.writeFile(iniPath, `${lines.join("\n")}\n`, "utf8");
    return { changed: true, addedKeys, backupPath };
  }
}
