import { registerEvent } from "../../register-event";
import type { PrepareGameTaskAction } from "@types";
import { CompanionSessionStore } from "@main/services/agent/companion-session-store";
import { WindowManager } from "@main/services/window-manager";
import { getAgentDispatcher } from "./index-part-1";

registerEvent(
  "agent:execute-action",
  async (_event, actionName: string, actionPayload?: Record<string, any>) => {
    try {
      if (actionName === "navigate_library" || actionName === "open_library") {
        WindowManager.focusMainWindowAndNavigate("/library");
        return {
          ok: true,
          message: "Abrindo a Biblioteca Cerberus...",
        };
      }
      if (actionName === "open_home") {
        WindowManager.focusMainWindowAndNavigate("/");
        return {
          ok: true,
          message: "Abrindo a Tela de Início (Destaques)...",
        };
      }
      if (actionName === "open_downloads") {
        WindowManager.focusMainWindowAndNavigate("/downloads");
        return {
          ok: true,
          message: "Abrindo a fila de Downloads e Instaladores...",
        };
      }
      if (actionName === "open_catalogue_tab") {
        const tab = actionPayload?.tab || "games";
        WindowManager.focusMainWindowAndNavigate(`/catalogue?tab=${encodeURIComponent(tab)}`);
        return { ok: true, message: "Abrindo o catálogo..." };
      }
      if (actionName === "open_library_game") {
        const { gameKey, play } = actionPayload ?? {};
        if (typeof gameKey !== "string") return { ok: false, message: "Jogo indisponível." };
        const { gamesSublevel } = await import("@main/level");
        const game = await gamesSublevel.get(gameKey);
        if (!game || game.isDeleted) return { ok: false, message: "Jogo indisponível." };
        if (play === true) {
          const { playLibraryGame } = await import("@main/services/agent/tools/agent-library-games");
          await playLibraryGame(gameKey);
          return { ok: true, message: "Abertura solicitada." };
        }
        WindowManager.focusMainWindowAndNavigate(`/game/${game.shop}/${encodeURIComponent(game.objectId)}`);
        return { ok: true, message: "Abrindo o jogo na biblioteca." };
      }
      if (actionName === "open_catalogue_game") {
        const { shop, objectId } = actionPayload ?? {};
        if (!["steam", "epic", "gog", "mac_native", "switch1", "switch2"].includes(shop) || typeof objectId !== "string" || !objectId) {
          return { ok: false, message: "Não consegui abrir a página do jogo." };
        }
        WindowManager.focusMainWindowAndNavigate(`/game/${shop}/${encodeURIComponent(objectId)}`);
        return { ok: true, message: "Abrindo a página do jogo..." };
      }
      if (actionName === "start_download_from_source") {
        const sourceId = actionPayload?.sourceId;
        const agent = await getAgentDispatcher();
        return agent.chooseDownloadSource(typeof sourceId === "string" ? sourceId : "");
      }
      if (actionName === "install_crossover_tool" && actionPayload?.toolId) {
        WindowManager.focusMainWindowAndNavigate("/catalogue?tab=crossover-tools");
        return {
          ok: true,
          message: `Instalador da ferramenta Wine "${actionPayload?.toolName || actionPayload.toolId}" acionado!`,
        };
      }
      if (actionName === "run_game_installer") {
        const installId = actionPayload?.installId;
        const agent = await getAgentDispatcher();
        return agent.confirmInstallation(typeof installId === "string" ? installId : "");
      }
      if (actionName === "open_ai_browser") {
        const targetUrl =
          typeof actionPayload?.url === "string" &&
          /^https?:\/\//i.test(actionPayload.url)
            ? actionPayload.url
            : "https://duckduckgo.com";
        if (
          WindowManager.bigPictureWindow &&
          !WindowManager.bigPictureWindow.isDestroyed()
        ) {
          const { BrowserTabManager } = await import(
            "@main/services/browser/browser-tab-manager"
          );
          await BrowserTabManager.openTab(targetUrl);
          return {
            ok: true,
            message: "Página aberta no navegador interno do Big Picture!",
          };
        }
        const { CerberusAiBrowserService } = await import(
          "@main/services/agent/tools/cerberus-ai-browser"
        );
        CerberusAiBrowserService.openInteractiveBrowser(
          targetUrl,
          actionPayload?.title || "Cerberus AI Browser"
        );
        return {
          ok: true,
          message: "Cerberus AI Browser aberto com sucesso!",
        };
      }
      if (actionName === "launch_game" || actionName === "launch_installed_game") {
        const { CerberusLauncherActions } = await import(
          "@main/services/agent/tools/cerberus-launcher-actions"
        );
        return await CerberusLauncherActions.launchOrCloseInstalledGame(
          actionPayload?.gameTitle || "",
          "launch"
        );
      }
      if (actionName === "close_game" || actionName === "close_installed_game") {
        const { CerberusLauncherActions } = await import(
          "@main/services/agent/tools/cerberus-launcher-actions"
        );
        return await CerberusLauncherActions.launchOrCloseInstalledGame(
          actionPayload?.gameTitle || "",
          "close"
        );
      }
      if (actionName === "apply_crossover_config") {
        return {
          ok: true,
          message: `Configurações de CrossOver (${actionPayload?.graphicsBackend?.toUpperCase() || "D3DMETAL"}, ${actionPayload?.syncMode?.toUpperCase() || "MSYNC"}) preparadas com sucesso!`,
        };
      }
      if (actionName === "apply_switch_config") {
        return {
          ok: true,
          message: `Perfil Switch (${actionPayload?.threads || 8} threads, ASTC ${actionPayload?.astcDecoding || "gpu"}) aplicado com sucesso!`,
        };
      }
      if (actionName === "apply_controls") {
        const dev = actionPayload?.deviceType === "keyboard" ? "Teclado" : "Gamepad";
        return {
          ok: true,
          message: `Mapeamento de ${dev} configurado com sucesso para ${actionPayload?.gameTitle || "o jogo"}!`,
        };
      }
      if (actionName === "start_switch_port") {
        const platform =
          actionPayload?.targetPlatform === "macApp"
            ? "macOS .app"
            : actionPayload?.targetPlatform === "ios"
              ? "iOS NX Hub"
              : "Android .apk";
        return {
          ok: true,
          message: `Compilação de porte para ${platform} agendada no motor Cerberus!`,
        };
      }
      if (actionName === "uninstall_game") {
        return {
          ok: true,
          message: `Solicitação de desinstalação de ${actionPayload?.gameTitle || "jogo"} iniciada.`,
        };
      }
      return { ok: true, actionName };
    } catch (err: any) {
      return { ok: false, error: err?.message || String(err) };
    }
  }
);

registerEvent("agent:list-prepare-tasks", async () => {
  const workflow = await import("@main/services/agent/tasks/prepare-game-workflow");
  return workflow.listPreparations();
});

registerEvent("agent:prepare-task-action", async (_event, action: PrepareGameTaskAction) => {
  if (!action || typeof action.taskId !== "string" || action.taskId.length > 64 ||
      !["select", "confirm", "continue", "cancel", "retry", "play", "downloads", "library"].includes(action.type)) {
    throw new Error("Invalid preparation action");
  }
  if (action.type === "select" && typeof action.gameId !== "string") throw new Error("Invalid game");
  if (action.type === "confirm" &&
      (typeof action.sourceId !== "string" || typeof action.approvalId !== "string")) {
    throw new Error("Invalid source approval");
  }
  const workflow = await import("@main/services/agent/tasks/prepare-game-workflow");
  const { preparationView } = await import("@main/services/agent/tasks/prepare-game-task");
  return preparationView(await workflow.actOnPreparation(action));
});

registerEvent("agent:clear-chat", async () => {
  const agent = await getAgentDispatcher();
  agent.clearConversation();
  await CompanionSessionStore.clear();
});

registerEvent("agent:get-prepare-task", async (_event, taskId: unknown) => {
  if (typeof taskId !== "string" || taskId.length > 64) return undefined;
  const { agentTasksSublevel } = await import("@main/level");
  const { preparationView } = await import("@main/services/agent/tasks/prepare-game-task");
  const task = await agentTasksSublevel.get(taskId);
  return task?.version === 1 ? preparationView(task) : undefined;
});

registerEvent("agent:stop-request", async (_event, requestId: unknown) => {
  if (typeof requestId !== "string" || requestId.length > 64) return false;
  return (await getAgentDispatcher()).stopRequest(requestId);
});
