import type { CerberusActionCard } from "@types";
import { CerberusLauncherActions } from "../tools/cerberus-launcher-actions.js";
import { downloadChoices, downloadReply, isAgentDownloadRequest, parseDownloadChoice, parseLibraryGameRequest } from "../tools/agent-download-replies.js";
import { CerberusAgentDispatcherLayer1 } from "./agent-dispatcher-layer-1";

export class CerberusAgentDispatcherLayer2 extends CerberusAgentDispatcherLayer1 {
  protected async handleInstallation(text: string, signal: AbortSignal): Promise<{
    content: string; actionCards?: CerberusActionCard[];
  } | undefined> {
    if (!this.pendingInstall && !this.activeInstall && !this.lastInstallation && !/\b(?:instal(?:a|ar|e)|install)\b/i.test(text)) return;
    const { parseAgentInstallIntent, parseAgentInstallConfirmation, prepareAgentInstall } =
      await import("../tools/agent-game-install.js");
    signal.throwIfAborted();

    const answer = parseAgentInstallConfirmation(text);
    if (this.pendingInstall && answer) {
      if (answer === "decline") {
        this.pendingInstall = undefined;
        return { content: this.config.language === "en-GB" ? "Installation cancelled." : "Instalação cancelada." };
      }
      return { content: (await this.confirmInstallation(this.pendingInstall.id, signal)).message };
    }

    const english = this.config.language === "en-GB";
    if (answer === "approve" && this.activeInstall) {
      return { content: english ? "The installer is already being prepared." : "A instalação já está sendo preparada." };
    }
    if (answer === "approve" && this.lastInstallation && this.lastInstallation.expires > Date.now()) {
      const { message } = this.lastInstallation;
      this.lastInstallation = undefined;
      return { content: message };
    }

    const title = parseAgentInstallIntent(text);
    if (title === null) {
      if (!answer) this.lastInstallation = undefined;
      return;
    }
    this.lastInstallation = undefined;
    const result = await prepareAgentInstall(title || this.lastDownloadedTitle || "", this.config.language === "en-GB");
    signal.throwIfAborted();
    this.pendingInstall = result.pending;
    return { content: result.message, actionCards: result.card ? [result.card] : undefined };
  }

  public async chooseDownloadSource(id: string, signal?: AbortSignal) {
    const english = this.config.language === "en-GB";
    const selected = this.pendingDownloadCandidates.find((candidate) => candidate.id === id);
    if (!selected || this.downloadStarting) return downloadReply({ state: "expired" }, undefined, english);
    const version = this.sourceLookupVersion;
    this.downloadStarting = true;
    try {
      const result = await CerberusLauncherActions.startDownloadFromSource(selected, signal);
      const reply = downloadReply(result, selected.gameTitle, english);
      if (reply.ok && version === this.sourceLookupVersion) {
        this.pendingDownloadCandidates = [];
        this.lastDownloadedTitle = selected.gameTitle;
      }
      return reply;
    } finally {
      this.downloadStarting = false;
    }
  }

  protected async handleDownloadRequest(text: string, signal: AbortSignal): Promise<{
    content: string; actionCards?: CerberusActionCard[];
  } | null> {
    const english = this.config.language === "en-GB";
    const choice = parseDownloadChoice(text);
    if (choice !== null && (this.pendingDownloadCandidates.length || isAgentDownloadRequest(text))) {
      const selected = this.pendingDownloadCandidates[choice];
      if (!selected) return { content: downloadReply({ state: "expired" }, undefined, english).message };
      const result = await this.chooseDownloadSource(selected.id, signal);
      return {
        content: result.message,
        actionCards: result.ok ? [{
          type: "game-action",
          title: english ? "View downloads" : "Ver downloads",
          data: { actionName: "open_downloads" },
        }] : undefined,
      };
    }

    const launchTitle = parseLibraryGameRequest(text);
    if (launchTitle === null && !isAgentDownloadRequest(text)) return null;
    const tab = CerberusLauncherActions.detectTargetTab(text);
    if (tab === "crossover-tools") return null;
    const version = ++this.sourceLookupVersion;
    this.pendingDownloadCandidates = [];
    const title = launchTitle ?? CerberusLauncherActions.extractGameTitleFromPrompt(text);
    if (!title) {
      return { content: english ? "Which game do you mean?" : "Qual é o jogo?" };
    }
    const library = await import("../tools/agent-library-games").catch(() => undefined);
    const matches = await library?.findLibraryGameMatches(title, launchTitle !== null);
    signal.throwIfAborted();
    const installed = matches?.filter((match) => match.installed || match.downloaded) ?? [];
    if (installed.length && library && version === this.sourceLookupVersion) {
      const cards = await Promise.all(installed.map(async (match): Promise<CerberusActionCard> => {
        const playable = await library.isLibraryGamePlayable(match.id);
        return {
          type: "game-action", title: match.title,
          data: {
            gameTitle: match.title, status: match.detail, actionName: "open_library_game",
            actionPayload: { gameKey: match.id, play: playable },
          },
        };
      }));
      if (version !== this.sourceLookupVersion) return { content: "" };
      this.lastTopicEntity = installed[0].title;
      return {
        content: installed.some((match) => match.installed)
          ? english ? "I found that game in your library." : "Encontrei o jogo na sua biblioteca."
          : english ? "This game already has a downloaded package." : "Esse jogo já tem um pacote baixado.",
        actionCards: cards,
      };
    }
    if (launchTitle !== null) {
      return { content: english ? "I couldn't find that game installed in your library."
        : "Não encontrei esse jogo instalado na sua biblioteca." };
    }
    const { game, candidates, lookupFailed } = await CerberusLauncherActions.findDownloadSourcesForGame(
      text, tab, /\binstal(?:ar|e|a)\b/i.test(text), matches?.length === 1 ? matches[0].catalogue : undefined, signal
    );
    signal.throwIfAborted();
    if (version !== this.sourceLookupVersion) {
      return { content: downloadReply({ state: "expired" }, undefined, english).message };
    }
    if (game) this.lastTopicEntity = game.title;
    this.pendingDownloadCandidates = candidates;
    return downloadChoices(title, candidates, game, lookupFailed, english, tab);
  }
}
