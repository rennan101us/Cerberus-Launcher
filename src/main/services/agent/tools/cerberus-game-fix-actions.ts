import fs from "node:fs/promises";
import path from "node:path";
import type { MacOSCompatibilityOptions } from "@types";
import {
  backupFileBeforeAutoFix,
  evaluateAgentPolicy,
  type CerberusPolicyMode,
} from "../harness/policy-engine.js";
import { DestructiveActionGuardError } from "../sandbox/code-mode-executor.js";
import {
  isAllowedConfigExtension,
  isPathInsideRoots,
  MAX_CONFIG_FILE_BYTES,
  mergeWineDllOverrides,
  resolveAllowedGameConfigRoots,
  resolveOriginalPathFromBackup,
  upsertIniKey,
} from "./cerberus-game-fix-helpers.js";

export interface GameConfigPatch {
  search?: string;
  replace?: string;
  iniSection?: string;
  iniKey?: string;
  iniValue?: string;
  fullContent?: string;
}

export interface PolicyCallOptions {
  confirmed?: boolean;
  policyMode?: CerberusPolicyMode;
}

async function findGameEntry(gameTitle: string): Promise<[string, any] | null> {
  const query = gameTitle.trim().toLowerCase();
  if (!query) return null;
  const { gamesSublevel } = await import("@main/level");
  const all = (await gamesSublevel.iterator().all()) as Array<[string, any]>;
  return (
    all.find(
      ([, g]) =>
        !g?.isDeleted &&
        typeof g?.title === "string" &&
        g.title.toLowerCase().includes(query)
    ) || null
  );
}

function enforceMutatingPolicy(
  actionLabel: string,
  summary: string,
  options?: PolicyCallOptions
): void {
  const decision = evaluateAgentPolicy("mutating_action", options?.policyMode ?? "balanced");
  if (decision.requiresConfirmation && options?.confirmed !== true) {
    throw new DestructiveActionGuardError(actionLabel, summary);
  }
}

export class CerberusGameFixActions {
  /** Lista arquivos de configuração (.ini/.cfg/.json/etc.) nas pastas permitidas do jogo. */
  public static async listConfigFiles(
    gameTitle: string,
    query?: string,
    maxResults = 30
  ): Promise<{ ok: boolean; gameTitle: string; roots: string[]; files: string[]; message: string }> {
    const entry = await findGameEntry(gameTitle);
    if (!entry) {
      return { ok: false, gameTitle, roots: [], files: [], message: `Jogo "${gameTitle}" não encontrado na biblioteca.` };
    }
    const [, game] = entry;
    const roots = await resolveAllowedGameConfigRoots(game);
    const filter = query?.trim().toLowerCase() || "";
    const files: string[] = [];

    const walk = async (dir: string, depth: number): Promise<void> => {
      if (depth > 4 || files.length >= maxResults) return;
      let entries: any[];
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const item of entries) {
        if (files.length >= maxResults) break;
        const full = path.join(dir, item.name);
        if (item.isDirectory()) {
          const lower = item.name.toLowerCase();
          if (["windows", "programdata", "node_modules", ".git", "shadercache"].includes(lower)) continue;
          await walk(full, depth + 1);
        } else if (item.isFile() && isAllowedConfigExtension(full)) {
          if (item.name.includes(".cerberus-bak-")) continue;
          if (!filter || full.toLowerCase().includes(filter)) {
            files.push(full);
          }
        }
      }
    };

    for (const root of roots) {
      await walk(root, 0);
    }

    return {
      ok: true,
      gameTitle: game.title,
      roots,
      files,
      message: files.length
        ? `${files.length} arquivo(s) de configuração encontrados para "${game.title}".`
        : `Nenhum arquivo de configuração encontrado nas pastas de "${game.title}".`,
    };
  }

  /** Lê um arquivo de configuração do jogo validando allowlist de diretório e extensão. */
  public static async readConfigFile(
    gameTitle: string,
    filePath: string
  ): Promise<{ ok: boolean; filePath: string; content: string; message: string }> {
    const entry = await findGameEntry(gameTitle);
    if (!entry) {
      return { ok: false, filePath, content: "", message: `Jogo "${gameTitle}" não encontrado.` };
    }
    const [, game] = entry;
    const roots = await resolveAllowedGameConfigRoots(game);
    const resolved = path.resolve(filePath);

    if (!isPathInsideRoots(resolved, roots)) {
      return { ok: false, filePath: resolved, content: "", message: "Acesso negado: arquivo fora das pastas permitidas do jogo." };
    }
    if (!isAllowedConfigExtension(resolved)) {
      return { ok: false, filePath: resolved, content: "", message: "Extensão de arquivo não permitida para edição de config." };
    }
    const stat = await fs.stat(resolved).catch(() => null);
    if (!stat || !stat.isFile() || stat.size > MAX_CONFIG_FILE_BYTES) {
      return { ok: false, filePath: resolved, content: "", message: "Arquivo inexistente ou excede o limite de 512 KB." };
    }
    const raw = await fs.readFile(resolved, "utf-8");
    return {
      ok: true,
      filePath: resolved,
      content: raw.slice(0, 12_000),
      message: `Configuração lida: ${path.basename(resolved)} (${raw.length} chars).`,
    };
  }

  /** Edita cirurgicamente um arquivo de config do jogo com backup .cerberus-bak automático. */
  public static async editConfigFile(
    gameTitle: string,
    filePath: string,
    patch: GameConfigPatch,
    options?: PolicyCallOptions
  ): Promise<{ ok: boolean; filePath: string; backupPath?: string; message: string }> {
    const entry = await findGameEntry(gameTitle);
    if (!entry) {
      return { ok: false, filePath, message: `Jogo "${gameTitle}" não encontrado.` };
    }
    const [, game] = entry;
    const roots = await resolveAllowedGameConfigRoots(game);
    const resolved = path.resolve(filePath);

    if (!isPathInsideRoots(resolved, roots) || !isAllowedConfigExtension(resolved)) {
      return { ok: false, filePath: resolved, message: "Arquivo fora do escopo seguro permitido para este jogo." };
    }

    const changeDesc = patch.iniKey
      ? `definir ${patch.iniSection ? `[${patch.iniSection}] ` : ""}${patch.iniKey}=${patch.iniValue ?? ""}`
      : patch.search
        ? `substituir "${patch.search.slice(0, 40)}"`
        : "atualizar conteúdo";

    enforceMutatingPolicy(
      `editConfigFile("${game.title}", "${path.basename(resolved)}")`,
      `Vou editar "${path.basename(resolved)}" de "${game.title}" (${changeDesc}) criando backup automático .cerberus-bak.`,
      options
    );

    const existing = await fs.readFile(resolved, "utf-8");
    let nextContent = existing;

    if (typeof patch.iniKey === "string" && patch.iniKey.trim()) {
      nextContent = upsertIniKey(existing, patch.iniSection, patch.iniKey.trim(), patch.iniValue ?? "");
    } else if (typeof patch.search === "string" && patch.search.length > 0) {
      if (!existing.includes(patch.search)) {
        return { ok: false, filePath: resolved, message: "Trecho alvo não encontrado no arquivo." };
      }
      nextContent = existing.replace(patch.search, patch.replace ?? "");
    } else if (typeof patch.fullContent === "string") {
      nextContent = patch.fullContent;
    } else {
      return { ok: false, filePath: resolved, message: "Nenhum patch válido informado." };
    }

    const backupPath = await backupFileBeforeAutoFix(resolved);
    await fs.writeFile(resolved, nextContent, "utf-8");
    return {
      ok: true,
      filePath: resolved,
      backupPath,
      message: `Arquivo "${path.basename(resolved)}" atualizado com sucesso. Backup salvo em "${path.basename(backupPath)}".`,
    };
  }

  /** Restaura um arquivo a partir de um backup .cerberus-bak criado pela Cerberus. */
  public static async restoreConfigBackup(
    gameTitle: string,
    backupPath: string
  ): Promise<{ ok: boolean; restoredPath?: string; message: string }> {
    const entry = await findGameEntry(gameTitle);
    if (!entry) return { ok: false, message: `Jogo "${gameTitle}" não encontrado.` };
    const [, game] = entry;
    const roots = await resolveAllowedGameConfigRoots(game);
    const resolvedBackup = path.resolve(backupPath);
    const originalPath = resolveOriginalPathFromBackup(resolvedBackup);

    if (!originalPath || !isPathInsideRoots(resolvedBackup, roots) || !isPathInsideRoots(originalPath, roots)) {
      return { ok: false, message: "Caminho de backup inválido ou fora das pastas permitidas do jogo." };
    }
    await fs.copyFile(resolvedBackup, originalPath);
    return {
      ok: true,
      restoredPath: originalPath,
      message: `Backup restaurado com sucesso em "${path.basename(originalPath)}".`,
    };
  }

  /** Aplica overrides de DLL (WINEDLLOVERRIDES) no jogo ou na garrafa CrossOver. */
  public static async setDllOverrides(
    gameTitle: string,
    overrides: Record<string, string> | string,
    options?: PolicyCallOptions & { scope?: "game" | "bottle" }
  ): Promise<{ ok: boolean; wineDllOverrides?: string; backupPath?: string; message: string }> {
    const entry = await findGameEntry(gameTitle);
    if (!entry) return { ok: false, message: `Jogo "${gameTitle}" não encontrado.` };
    const [gameKey, game] = entry;
    const scope = options?.scope ?? "game";

    const currentEnv: Record<string, string> = {
      ...(game.macOSCompatibility?.environmentVariables || {}),
    };
    const merged = mergeWineDllOverrides(currentEnv.WINEDLLOVERRIDES, overrides);

    enforceMutatingPolicy(
      `setDllOverrides("${game.title}")`,
      `Vou aplicar WINEDLLOVERRIDES="${merged}" em "${game.title}" (escopo: ${scope === "bottle" ? "garrafa CrossOver" : "somente este jogo"}).`,
      options
    );

    if (scope === "bottle") {
      const bottleName = game.macOSCompatibility?.bottleName;
      if (!bottleName) {
        return { ok: false, message: `O jogo "${game.title}" não possui garrafa CrossOver vinculada.` };
      }
      const { CrossOverDetector } = await import("@main/services/crossover/crossover-detector");
      const bottlesDir = await CrossOverDetector.getBottlesDirectory();
      const confPath = path.join(bottlesDir, bottleName, "cxbottle.conf");
      const raw = await fs.readFile(confPath, "utf-8");
      const backupPath = await backupFileBeforeAutoFix(confPath);
      const next = upsertIniKey(raw, "EnvironmentVariables", '"WINEDLLOVERRIDES"', `"${merged}"`);
      await fs.writeFile(confPath, next, "utf-8");
      return {
        ok: true,
        wineDllOverrides: merged,
        backupPath,
        message: `WINEDLLOVERRIDES="${merged}" aplicado na garrafa "${bottleName}" (backup criado).`,
      };
    }

    const { gamesSublevel } = await import("@main/level");
    if (merged) currentEnv.WINEDLLOVERRIDES = merged;
    else delete currentEnv.WINEDLLOVERRIDES;

    await gamesSublevel.put(gameKey, {
      ...game,
      macOSCompatibility: {
        ...(game.macOSCompatibility || {}),
        environmentVariables: currentEnv,
      },
    });
    return {
      ok: true,
      wineDllOverrides: merged,
      message: `WINEDLLOVERRIDES="${merged}" salvo nas variáveis de ambiente de "${game.title}".`,
    };
  }

  /** Ajusta launchOptions, variáveis de ambiente e opções de compatibilidade macOS de um jogo. */
  public static async setLaunchOptionsAndEnv(
    gameTitle: string,
    patch: {
      launchOptions?: string | null;
      appendLaunchOptions?: string;
      envVars?: Record<string, string | null>;
      macOSCompatibility?: Partial<MacOSCompatibilityOptions>;
    },
    options?: PolicyCallOptions
  ): Promise<{ ok: boolean; launchOptions?: string | null; envVars?: Record<string, string>; message: string }> {
    const entry = await findGameEntry(gameTitle);
    if (!entry) return { ok: false, message: `Jogo "${gameTitle}" não encontrado.` };
    const [gameKey, game] = entry;

    let nextLaunchOptions: string | null = game.launchOptions ?? null;
    if (patch.launchOptions !== undefined) {
      nextLaunchOptions = patch.launchOptions;
    } else if (patch.appendLaunchOptions?.trim()) {
      const token = patch.appendLaunchOptions.trim();
      const existing = (nextLaunchOptions || "").trim();
      nextLaunchOptions = existing.includes(token) ? existing : `${existing} ${token}`.trim();
    }

    const nextEnv: Record<string, string> = {
      ...(game.macOSCompatibility?.environmentVariables || {}),
    };
    if (patch.envVars) {
      for (const [k, v] of Object.entries(patch.envVars)) {
        if (v === null || v === "") delete nextEnv[k];
        else nextEnv[k] = v;
      }
    }

    const summaryParts: string[] = [];
    if (patch.launchOptions !== undefined || patch.appendLaunchOptions) {
      summaryParts.push(`launchOptions="${nextLaunchOptions || "(vazio)"}"`);
    }
    if (patch.envVars) {
      summaryParts.push(`envVars=${JSON.stringify(patch.envVars)}`);
    }
    if (patch.macOSCompatibility) {
      summaryParts.push(`macOSCompatibility=${JSON.stringify(patch.macOSCompatibility)}`);
    }

    enforceMutatingPolicy(
      `setLaunchOptionsAndEnv("${game.title}")`,
      `Vou atualizar as opções de execução de "${game.title}": ${summaryParts.join(", ")}.`,
      options
    );

    const { gamesSublevel } = await import("@main/level");
    await gamesSublevel.put(gameKey, {
      ...game,
      launchOptions: nextLaunchOptions,
      macOSCompatibility: {
        ...(game.macOSCompatibility || {}),
        ...(patch.macOSCompatibility || {}),
        environmentVariables: nextEnv,
      },
    });

    return {
      ok: true,
      launchOptions: nextLaunchOptions,
      envVars: nextEnv,
      message: `Opções de execução atualizadas para "${game.title}": ${summaryParts.join(" | ")}.`,
    };
  }
}
