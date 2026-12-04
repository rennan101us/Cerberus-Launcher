import type { CerberusActionCard } from "@types";
import { CerberusLauncherActionsLayer1 } from "./cerberus-launcher-actions-parts/cerberus-launcher-actions-layer-1";
export * from "./cerberus-launcher-actions-parts/cerberus-launcher-actions-shared";

export class CerberusLauncherActions extends CerberusLauncherActionsLayer1 {
  public static async launchOrCloseInstalledGame(
    gameTitle: string,
    mode: "launch" | "close" = "launch"
  ): Promise<{ ok: boolean; message: string; card?: CerberusActionCard }> {
    const clean = this.extractGameTitleFromPrompt(gameTitle) || gameTitle.trim();
    try {
      const level = await import("@main/level").catch(() => null);
      if (level?.gamesSublevel) {
        const allGames = (await level.gamesSublevel.iterator().all()) as Array<[string, any]>;
        const found = allGames.find(
          ([, g]) =>
            g?.title &&
            !g?.isDeleted &&
            g.title.toLowerCase().includes(clean.toLowerCase())
        );

        if (found) {
          const [, game] = found;
          const wmMod = await import("@main/services/window-manager").catch(() => null);
          wmMod?.WindowManager?.focusMainWindowAndNavigate?.(
            `/game/${encodeURIComponent(game.shop)}/${encodeURIComponent(game.objectId)}`
          );

          const card: CerberusActionCard = {
            type: "game-action",
            title:
              mode === "launch"
                ? `Iniciar Jogo: ${game.title}`
                : `Encerrar Processo: ${game.title}`,
            data: {
              gameTitle: game.title,
              status: mode === "launch" ? "Pronto para Jogar" : "Encerrando",
              actionName: "navigate_library",
              description:
                mode === "launch"
                  ? `Abrindo página de ${game.title} na Biblioteca Cerberus`
                  : `Solicitando encerramento seguro de ${game.title}`,
            },
          };

          return {
            ok: true,
            message:
              mode === "launch"
                ? `Abrindo "${game.title}" na sua Biblioteca Cerberus!`
                : `Solicitando o encerramento de "${game.title}".`,
            card,
          };
        }
      }
    } catch {}

    return {
      ok: false,
      message: `Não localizei "${clean}" instalado na sua biblioteca local. Deseja que eu procure nos catálogos para baixar e instalar?`,
    };
  }
}
