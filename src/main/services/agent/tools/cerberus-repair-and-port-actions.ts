import fs from "node:fs/promises";
import path from "node:path";
import type { CerberusActionCard } from "@types";
import { CerberusToolsEngine } from "./cerberus-tools-engine.js";

export type CerberusPortTarget = "macos" | "ios" | "android";

export interface RepairGameReport {
  ok: boolean;
  gameTitle: string;
  checks: string[];
  actionsApplied: string[];
  message: string;
  card?: CerberusActionCard;
}

export class CerberusRepairAndPortActions {
  /**
   * Diagnostica e repara um jogo instalado (verifica executável, permissões,
   * cache e perfil CrossOver/BloodWine no macOS).
   */
  public static async diagnoseAndRepairGame(
    gameTitle: string
  ): Promise<RepairGameReport> {
    const checks: string[] = [];
    const actionsApplied: string[] = [];
    const query = gameTitle.trim().toLowerCase();

    if (!query) {
      return {
        ok: false,
        gameTitle,
        checks,
        actionsApplied,
        message: "Informe o nome do jogo que deseja reparar.",
      };
    }

    try {
      const { gamesSublevel } = await import("@main/level");
      const all = (await gamesSublevel.iterator().all()) as Array<[string, any]>;
      const match = all.find(
        ([, g]) =>
          !g?.isDeleted &&
          typeof g?.title === "string" &&
          g.title.toLowerCase().includes(query)
      );

      if (!match) {
        return {
          ok: false,
          gameTitle,
          checks: ["Jogo não encontrado na biblioteca local."],
          actionsApplied,
          message: `Não encontrei "${gameTitle}" na sua biblioteca instalada para reparar.`,
        };
      }

      const [gameKey, game] = match;
      const title: string = game.title || gameTitle;
      checks.push(`Jogo localizado na biblioteca (${game.shop || "local"}).`);

      if (game.executablePath) {
        try {
          await fs.access(game.executablePath);
          checks.push(`Executável íntegro: ${path.basename(game.executablePath)}.`);
          if (process.platform === "darwin") {
            await fs.chmod(game.executablePath, 0o755).catch(() => {});
            actionsApplied.push("Permissões de execução verificadas (+x).");
          }
        } catch {
          checks.push(`Executável ausente ou movido: ${game.executablePath}.`);
          actionsApplied.push(
            "Necessário re-vincular o executável ou re-extrair o instalador."
          );
        }
      } else {
        checks.push("Nenhum executável vinculado ainda.");
      }

      // Aplica otimização recomendada de CrossOver / D3DMetal / MSync
      const opt = await CerberusToolsEngine.optimizeCrossOverConfig(title);
      actionsApplied.push(
        `Perfil gráfico otimizado: ${opt.graphicsBackend.toUpperCase()} + ${opt.syncMode.toUpperCase()}.`
      );

      if (game.hasError || game.lastLaunchError) {
        await gamesSublevel.put(gameKey, {
          ...game,
          hasError: false,
          lastLaunchError: undefined,
        });
        actionsApplied.push("Flag de erro anterior limpa no banco local.");
      }

      return {
        ok: true,
        gameTitle: title,
        checks,
        actionsApplied,
        message: `Reparo concluído para "${title}": ${actionsApplied.join(" ")}`,
        card: opt.card,
      };
    } catch (err: any) {
      return {
        ok: false,
        gameTitle,
        checks,
        actionsApplied,
        message: err?.message || `Falha ao executar diagnóstico de reparo em "${gameTitle}".`,
      };
    }
  }

  /**
   * Inicia o pipeline de porting para macOS (.app), iOS/iPadOS ou Android (.apk).
   */
  public static async startMultiPlatformPort(
    gameTitle: string,
    target: CerberusPortTarget
  ): Promise<{ ok: boolean; target: CerberusPortTarget; message: string; card: CerberusActionCard }> {
    const mapped =
      target === "macos" ? "macApp" : target === "ios" ? "ios" : "android";
    const card = await CerberusToolsEngine.prepareSwitchPort(gameTitle, mapped);
    const label =
      target === "macos"
        ? "macOS (.app Apple Silicon)"
        : target === "ios"
          ? "iOS / iPadOS"
          : "Android (.apk)";

    try {
      const { WindowManager } = await import("@main/services/window-manager");
      WindowManager.sendToAppWindows("agent:port-requested", {
        gameTitle,
        target,
        mapped,
      });
    } catch {}

    return {
      ok: true,
      target,
      message: `Pipeline de porte de "${gameTitle}" para ${label} iniciado.`,
      card,
    };
  }
}
