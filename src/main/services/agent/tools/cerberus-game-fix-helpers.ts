import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const ALLOWED_CONFIG_EXTENSIONS = new Set([
  ".ini",
  ".cfg",
  ".json",
  ".xml",
  ".txt",
  ".conf",
  ".yaml",
  ".yml",
  ".toml",
]);

export const MAX_CONFIG_FILE_BYTES = 512 * 1024; // 512 KB

export function isAllowedConfigExtension(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return ALLOWED_CONFIG_EXTENSIONS.has(ext);
}

export function isPathInsideRoots(targetPath: string, allowedRoots: string[]): boolean {
  const resolvedTarget = path.resolve(targetPath);
  return allowedRoots.some((root) => {
    if (!root) return false;
    const resolvedRoot = path.resolve(root);
    return (
      resolvedTarget === resolvedRoot ||
      resolvedTarget.startsWith(resolvedRoot + path.sep)
    );
  });
}

/**
 * Resolve o diretório raiz de instalação a partir do executável,
 * subindo pastas comuns como Binaries/Win64 ou bin.
 */
export function resolveGameInstallRoot(executablePath?: string | null): string | null {
  if (!executablePath) return null;
  let dir = path.dirname(path.resolve(executablePath));
  for (let i = 0; i < 3; i++) {
    const base = path.basename(dir).toLowerCase();
    if (["win64", "win32", "binaries", "bin", "x64", "x86", "shipping"].includes(base)) {
      dir = path.dirname(dir);
    } else {
      break;
    }
  }
  return dir;
}

/**
 * Monta os diretórios permitidos para leitura/edição de configs de um jogo:
 * - Pasta de instalação do jogo
 * - Garrafa CrossOver/Wine do jogo (cxbottle.conf, AppData, Documents, Saved Games)
 * - ~/Library/Application Support/<pasta correspondente ao jogo> (macOS)
 */
export async function resolveAllowedGameConfigRoots(game: {
  title?: string;
  executablePath?: string | null;
  winePrefixPath?: string | null;
  macOSCompatibility?: { bottleName?: string };
}): Promise<string[]> {
  const roots: string[] = [];
  const installRoot = resolveGameInstallRoot(game.executablePath);
  if (installRoot) roots.push(installRoot);

  if (game.winePrefixPath) {
    roots.push(path.resolve(game.winePrefixPath));
  }

  const bottleName = game.macOSCompatibility?.bottleName;
  if (bottleName) {
    try {
      const { CrossOverDetector } = await import(
        "@main/services/crossover/crossover-detector"
      );
      const bottlesDir = await CrossOverDetector.getBottlesDirectory();
      if (bottlesDir) {
        roots.push(path.join(bottlesDir, bottleName));
      }
    } catch {
      // ignore if CrossOverDetector unavailable in unit tests
    }
  }

  if (process.platform === "darwin" && game.title) {
    const appSupport = path.join(os.homedir(), "Library", "Application Support");
    const tokens = game.title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 4);
    try {
      const entries = await fs.readdir(appSupport, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const lower = entry.name.toLowerCase();
        if (tokens.some((tok) => lower.includes(tok))) {
          roots.push(path.join(appSupport, entry.name));
        }
      }
    } catch {
      // ignore unreadable Application Support
    }
  }

  return Array.from(new Set(roots));
}

/**
 * Atualiza ou insere uma chave em arquivo INI/CFG preservando seções existentes.
 */
export function upsertIniKey(
  content: string,
  section: string | undefined,
  key: string,
  value: string
): string {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const keyRegex = new RegExp(`^(\\s*${escapedKey}\\s*=).*$`, "i");

  if (!section) {
    const idx = lines.findIndex((l) => keyRegex.test(l));
    if (idx >= 0) {
      lines[idx] = `${key}=${value}`;
      return lines.join(eol);
    }
    return [...lines, `${key}=${value}`].join(eol);
  }

  const normalizedSection = section.trim().toLowerCase();
  let inSection = false;
  let sectionStart = -1;
  let sectionEnd = lines.length;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      const secName = trimmed.slice(1, -1).trim().toLowerCase();
      if (inSection) {
        sectionEnd = i;
        break;
      }
      if (secName === normalizedSection) {
        inSection = true;
        sectionStart = i;
      }
    } else if (inSection && keyRegex.test(lines[i])) {
      lines[i] = `${key}=${value}`;
      return lines.join(eol);
    }
  }

  if (sectionStart >= 0) {
    lines.splice(sectionEnd, 0, `${key}=${value}`);
    return lines.join(eol);
  }

  const suffix = content.endsWith("\n") || content.length === 0 ? "" : eol;
  return `${content}${suffix}[${section}]${eol}${key}=${value}${eol}`;
}

/**
 * Mescla overrides no formato WINEDLLOVERRIDES (ex.: "d3d11=n,b;nvapi64=d").
 */
export function mergeWineDllOverrides(
  existing: string | undefined,
  incoming: Record<string, string> | string
): string {
  const map = new Map<string, string>();
  const ingest = (raw: string) => {
    for (const part of raw.split(";")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const eq = trimmed.indexOf("=");
      if (eq > 0) {
        const dll = trimmed.slice(0, eq).trim().toLowerCase();
        const mode = trimmed.slice(eq + 1).trim();
        if (dll && mode) map.set(dll, mode);
      }
    }
  };

  if (existing) ingest(existing);
  if (typeof incoming === "string") {
    ingest(incoming);
  } else {
    for (const [dll, mode] of Object.entries(incoming)) {
      const cleanDll = dll.trim().toLowerCase();
      if (!cleanDll) continue;
      if (!mode || mode.trim() === "") {
        map.delete(cleanDll);
      } else {
        map.set(cleanDll, mode.trim());
      }
    }
  }

  return Array.from(map.entries())
    .map(([dll, mode]) => `${dll}=${mode}`)
    .join(";");
}

/**
 * Resolve o caminho original a partir de um backup criado por `backupFileBeforeAutoFix`.
 */
export function resolveOriginalPathFromBackup(backupPath: string): string | null {
  const dir = path.dirname(backupPath);
  const ext = path.extname(backupPath);
  const base = path.basename(backupPath, ext);
  const match = /^(.+)\.cerberus-bak-\d{4}-\d{2}-\d{2}T[\d-]+Z$/i.exec(base);
  if (!match) return null;
  return path.join(dir, `${match[1]}${ext}`);
}
