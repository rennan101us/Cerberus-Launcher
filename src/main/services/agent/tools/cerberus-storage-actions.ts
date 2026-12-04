import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DestructiveActionGuardError } from "../sandbox/code-mode-executor.js";
import { isPathInsideRoots, resolveGameInstallRoot } from "./cerberus-game-fix-helpers.js";

export type RemovalMode = "trash" | "permanent";

export interface DiskSpaceReport {
  label: string;
  path: string;
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usedPercent: number;
  summary: string;
}

export interface LeftoverInstallerItem {
  gameTitle: string;
  path: string;
  sizeBytes: number;
  sizeFormatted: string;
  kind: "archive" | "installer_dir" | "installer_file";
}

const INSTALLER_EXTENSIONS = new Set([".zip", ".rar", ".7z", ".iso", ".dmg", ".pkg", ".exe", ".msi", ".bin"]);

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`;
}

export function normalizeTitleForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/\[.*?\]|\(.*?\)/g, " ")
    .replace(/\b(fitgirl|dodi|repack|portable|setup|installer|v\d[\d.]*|build\s*\d+|gog|codex|elamigos|rune|tenoke|goldberg)\b/gi, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchesInstalledGameTitle(entryName: string, gameTitle: string): boolean {
  const normEntry = normalizeTitleForMatch(entryName);
  const normGame = normalizeTitleForMatch(gameTitle);
  if (normGame.length < 4 || normEntry.length < 4) return false;
  if (normEntry.includes(normGame) || normGame.includes(normEntry)) return true;
  const gameTokens = normGame.split(/\s+/).filter((t) => t.length >= 3);
  if (gameTokens.length < 2) return false;
  const matched = gameTokens.filter((t) => normEntry.includes(t));
  return matched.length >= Math.min(gameTokens.length, 3) && matched.length / gameTokens.length >= 0.75;
}

async function computePathSizeBytes(targetPath: string, depth = 0): Promise<number> {
  if (depth > 4) return 0;
  const stat = await fs.lstat(targetPath).catch(() => null);
  if (!stat) return 0;
  if (!stat.isDirectory()) return stat.size;
  let total = 0;
  const entries = await fs.readdir(targetPath, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    total += await computePathSizeBytes(path.join(targetPath, e.name), depth + 1);
  }
  return total;
}

async function getConfiguredScanRoots(): Promise<string[]> {
  const roots: string[] = [];
  try {
    const { db, levelKeys } = await import("@main/level");
    const prefs = (await db.get(levelKeys.userPreferences, { valueEncoding: "json" }).catch(() => null)) as any;
    if (typeof prefs?.downloadsPath === "string" && prefs.downloadsPath.trim()) {
      roots.push(path.resolve(prefs.downloadsPath.trim()));
    }
  } catch {
    // ignore unavailable userPreferences in isolated test runs
  }
  try {
    const { CerberusPathsService } = await import("@main/services/cerberus-paths");
    const cacheDir = CerberusPathsService.getDefaultCacheRoot();
    if (typeof cacheDir === "string" && cacheDir.trim()) {
      roots.push(path.resolve(cacheDir.trim()));
    }
  } catch {
    // ignore unavailable CerberusPathsService in isolated test runs
  }
  return Array.from(new Set(roots));
}

export class CerberusStorageActions {
  /** Retorna espaço total, livre e usado do disco do sistema e do volume de armazenamento do Cerberus. */
  public static async getDiskInfo(targetPath?: string): Promise<{
    ok: boolean;
    disks: DiskSpaceReport[];
    summary: string;
  }> {
    const { getDiskUsage } = await import("@main/services/disk-usage");
    const scanRoots = await getConfiguredScanRoots();
    const candidates: Array<{ label: string; path: string }> = targetPath
      ? [{ label: "Caminho consultado", path: path.resolve(targetPath) }]
      : [
          { label: "Disco do Sistema", path: os.homedir() },
          ...scanRoots.map((p, idx) => ({
            label: idx === 0 ? "Volume de Downloads/Jogos do Cerberus" : `Armazenamento Cerberus ${idx + 1}`,
            path: p,
          })),
        ];

    const disks: DiskSpaceReport[] = [];
    const seenTotals = new Set<string>();

    for (const item of candidates) {
      const usage = await getDiskUsage(item.path);
      if (!usage) continue;
      const dedupKey = `${usage.total}:${Math.round(usage.free / 1e8)}`;
      if (!targetPath && seenTotals.has(dedupKey)) continue;
      seenTotals.add(dedupKey);
      const usedBytes = Math.max(0, usage.total - usage.free);
      const usedPercent = Math.round((usedBytes / usage.total) * 100);
      disks.push({
        label: item.label,
        path: item.path,
        totalBytes: usage.total,
        freeBytes: usage.free,
        usedBytes,
        usedPercent,
        summary: `${item.label} (${item.path}): ${formatBytes(usage.free)} livres de ${formatBytes(usage.total)} (${usedPercent}% em uso)`,
      });
    }

    return {
      ok: disks.length > 0,
      disks,
      summary: disks.length
        ? disks.map((d) => d.summary).join(" | ")
        : "Não foi possível consultar o espaço em disco.",
    };
  }

  /** Procura instaladores sobrando nas pastas configuradas do Cerberus para jogos já instalados. */
  public static async findLeftoverInstallers(gameTitleFilter?: string): Promise<{
    ok: boolean;
    scanRoots: string[];
    items: LeftoverInstallerItem[];
    totalReclaimableBytes: number;
    totalReclaimableFormatted: string;
    message: string;
  }> {
    const scanRoots = await getConfiguredScanRoots();
    const { gamesSublevel } = await import("@main/level");
    const allGames = (await gamesSublevel.iterator().all()) as Array<[string, any]>;

    const installedGames: Array<{ title: string; installRoot: string }> = [];
    for (const [, g] of allGames) {
      if (g?.isDeleted || !g?.title || !g?.executablePath) continue;
      if (gameTitleFilter && !g.title.toLowerCase().includes(gameTitleFilter.toLowerCase())) continue;
      const exists = await fs.access(g.executablePath).then(() => true).catch(() => false);
      if (!exists) continue;
      const installRoot = resolveGameInstallRoot(g.executablePath);
      if (installRoot) installedGames.push({ title: g.title, installRoot });
    }

    const activeInstallRoots = installedGames.map((g) => g.installRoot);
    const items: LeftoverInstallerItem[] = [];

    for (const root of scanRoots) {
      const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        const fullPath = path.join(root, entry.name);
        // Nunca marcar a pasta de um jogo instalado ativo!
        if (activeInstallRoots.some((r) => r === fullPath || r.startsWith(fullPath + path.sep))) {
          continue;
        }
        const ext = path.extname(entry.name).toLowerCase();
        const isInstallerArchive = entry.isFile() && INSTALLER_EXTENSIONS.has(ext);
        const isDir = entry.isDirectory();
        if (!isInstallerArchive && !isDir) continue;

        const matchedGame = installedGames.find((g) => matchesInstalledGameTitle(entry.name, g.title));
        if (!matchedGame) continue;

        const sizeBytes = await computePathSizeBytes(fullPath);
        if (sizeBytes <= 0) continue;

        items.push({
          gameTitle: matchedGame.title,
          path: fullPath,
          sizeBytes,
          sizeFormatted: formatBytes(sizeBytes),
          kind: isDir ? "installer_dir" : ext === ".exe" || ext === ".msi" || ext === ".pkg" ? "installer_file" : "archive",
        });
      }
    }

    const totalReclaimableBytes = items.reduce((acc, i) => acc + i.sizeBytes, 0);
    return {
      ok: true,
      scanRoots,
      items,
      totalReclaimableBytes,
      totalReclaimableFormatted: formatBytes(totalReclaimableBytes),
      message: items.length
        ? `Encontrei ${items.length} instalador(es) de jogos já instalados totalizando ${formatBytes(totalReclaimableBytes)}.`
        : "Nenhum instalador sobrando de jogos já instalados foi encontrado nas pastas do Cerberus.",
    };
  }

  /** Remove instaladores listados exigindo confirmação + escolha explícita entre Lixeira ou Exclusão Permanente. */
  public static async deleteInstallers(
    targetPaths: string[],
    options?: { mode?: RemovalMode; confirmed?: boolean }
  ): Promise<{ ok: boolean; removed: string[]; freedBytes: number; freedFormatted: string; message: string }> {
    const scanRoots = await getConfiguredScanRoots();
    const validPaths = targetPaths
      .map((p) => path.resolve(p))
      .filter((p) => isPathInsideRoots(p, scanRoots));

    if (validPaths.length === 0) {
      return { ok: false, removed: [], freedBytes: 0, freedFormatted: "0 B", message: "Nenhum caminho de instalador válido dentro das pastas do Cerberus." };
    }

    let totalBytes = 0;
    for (const p of validPaths) totalBytes += await computePathSizeBytes(p);

    if (options?.confirmed !== true || (options?.mode !== "trash" && options?.mode !== "permanent")) {
      throw new DestructiveActionGuardError(
        `deleteInstallers(${validPaths.length} item(s))`,
        `Vou remover ${validPaths.length} instalador(es) (${formatBytes(totalBytes)}): ${validPaths.map((p) => path.basename(p)).join(", ")}. Você prefere mover para a Lixeira do macOS ou apagar permanentemente?`
      );
    }

    const removed: string[] = [];
    for (const p of validPaths) {
      if (options.mode === "trash") {
        const { shell } = await import("electron");
        await shell.trashItem(p);
      } else {
        await fs.rm(p, { recursive: true, force: true });
      }
      removed.push(p);
    }

    return {
      ok: true,
      removed,
      freedBytes: totalBytes,
      freedFormatted: formatBytes(totalBytes),
      message:
        options.mode === "trash"
          ? `${removed.length} instalador(es) (${formatBytes(totalBytes)}) movido(s) para a Lixeira do macOS.`
          : `${removed.length} instalador(es) (${formatBytes(totalBytes)}) apagado(s) permanentemente.`,
    };
  }

  /** Desinstala um jogo usando GameUninstallService, preservando saves por padrão e perguntando Lixeira vs Permanente. */
  public static async uninstallGame(
    gameTitle: string,
    options?: { mode?: RemovalMode; deleteSaves?: boolean; removeFromLibrary?: boolean; confirmed?: boolean }
  ): Promise<{ ok: boolean; removedPaths: string[]; warnings: string[]; message: string }> {
    const { gamesSublevel } = await import("@main/level");
    const all = (await gamesSublevel.iterator().all()) as Array<[string, any]>;
    const query = gameTitle.trim().toLowerCase();
    const match = all.find(
      ([, g]) => !g?.isDeleted && typeof g?.title === "string" && g.title.toLowerCase().includes(query)
    );
    if (!match) {
      return { ok: false, removedPaths: [], warnings: [], message: `Jogo "${gameTitle}" não encontrado na biblioteca.` };
    }

    const [, game] = match;
    const { GameUninstallService } = await import("@main/services/uninstall/game-uninstall-service");
    const preview = await GameUninstallService.getUninstallPreview(game.shop, game.objectId);
    const deleteSaves = options?.deleteSaves === true;

    if (options?.confirmed !== true || (options?.mode !== "trash" && options?.mode !== "permanent")) {
      const sizeStr = preview.installSizeBytes ? ` (${formatBytes(preview.installSizeBytes)})` : "";
      const savesNote = deleteSaves
        ? "ATENÇÃO: seus saves TAMBÉM serão apagados conforme solicitado."
        : "Seus saves serão preservados.";
      throw new DestructiveActionGuardError(
        `uninstallGame("${game.title}")`,
        `Confirmar desinstalação de "${game.title}"${sizeStr}? ${savesNote} Você prefere mover os arquivos para a Lixeira do macOS ou apagar permanentemente?`
      );
    }

    const res = await GameUninstallService.uninstallGame(game.shop, game.objectId, {
      deleteSaves,
      removeFromLibrary: options?.removeFromLibrary ?? false,
      permanentDelete: options.mode === "permanent",
    });

    return {
      ok: res.ok,
      removedPaths: res.removedPaths,
      warnings: res.warnings,
      message: res.ok
        ? `"${game.title}" desinstalado (${options.mode === "permanent" ? "exclusão permanente" : "movido para a Lixeira"}). ${deleteSaves ? "Saves removidos." : "Saves preservados."}`
        : res.error || `Falha ao desinstalar "${game.title}".`,
    };
  }
}
