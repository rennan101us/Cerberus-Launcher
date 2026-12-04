import type { CerberusAgentConfig } from "@types";
import { CerberusKeyBalancer } from "../key-balancer.js";
import { type DownloadSourceCandidate } from "../tools/cerberus-launcher-actions.js";
import type { PendingAgentInstall } from "../tools/agent-game-install.js";
import { normalizeGameTitle } from "../tasks/prepare-game-intent.js";
import { PURE_GREETING_REGEX } from "./agent-dispatcher-shared";

export class CerberusAgentDispatcherLayer1 {
  protected keyBalancer: CerberusKeyBalancer;

  protected config: CerberusAgentConfig;

  protected history: Array<{ role: "user" | "assistant"; content: string }> = [];

  protected lastTopicEntity: string = "";

  protected pendingDownloadCandidates: DownloadSourceCandidate[] = [];

  protected sourceLookupVersion = 0;

  protected downloadStarting = false;

  protected conversationVersion = 0;

  protected pendingInstall?: PendingAgentInstall;

  protected lastDownloadedTitle?: string;

  protected activeInstall?: { title: string; controller: AbortController };

  protected lastInstallation?: { message: string; expires: number };

  protected readonly requests = new Map<string, AbortController>();

  constructor(config?: Partial<CerberusAgentConfig>) {
    const initialGroqKeys = config?.groqApiKeys || (config?.groqApiKey ? [config.groqApiKey] : []);
    this.config = {
      googleApiKeys: config?.googleApiKeys || [],
      groqApiKeys: initialGroqKeys,
      groqApiKey: initialGroqKeys[0],
      nvidiaApiKeys: config?.nvidiaApiKeys || [],
      preferredProvider: config?.preferredProvider || "auto",
      language: config?.language || "pt-BR",
      voiceEnabled: config?.voiceEnabled ?? true,
      voicePitch: config?.voicePitch ?? 0,
      voiceRate: config?.voiceRate ?? 0,
      ttsEngine: config?.ttsEngine || "edge",
      voicePersona: config?.voicePersona || "vivienne_bright",
      elevenLabsApiKey: config?.elevenLabsApiKey,
      installedLocalEngines: config?.installedLocalEngines,
      globalHotkeyEnabled: config?.globalHotkeyEnabled ?? true,
      hotkeySequence: config?.hotkeySequence || "CommandOrControl+Alt+C",
      gamepadHotkey: config?.gamepadHotkey,
      microphoneDeviceId: config?.microphoneDeviceId,
      microphoneSensitivity: config?.microphoneSensitivity ?? 0.026,
      voiceVolumeBoost: config?.voiceVolumeBoost ?? 1.25,
    };
    this.keyBalancer = new CerberusKeyBalancer(
      this.config.googleApiKeys,
      this.config.groqApiKeys,
      this.config.nvidiaApiKeys
    );
  }

  public stopRequest(requestId: string): boolean {
    const request = this.requests.get(requestId);
    if (!request || request.signal.aborted) return false;
    request.abort();
    return true;
  }

  public clearConversation(): void {
    this.conversationVersion++;
    for (const request of this.requests.values()) request.abort();
    this.pendingInstall = undefined;
    this.lastInstallation = undefined;
    this.lastDownloadedTitle = undefined;
    this.sourceLookupVersion++;
    this.history = [];
    this.lastTopicEntity = "";
    this.pendingDownloadCandidates = [];
  }

  public updateConfig(newConfig: Partial<CerberusAgentConfig>): void {
    const nextGroq =
      newConfig.groqApiKeys || (newConfig.groqApiKey ? [newConfig.groqApiKey] : this.config.groqApiKeys);
    this.config = {
      ...this.config,
      ...newConfig,
      groqApiKeys: nextGroq,
      groqApiKey: nextGroq[0],
      nvidiaApiKeys: newConfig.nvidiaApiKeys ?? this.config.nvidiaApiKeys,
      preferredProvider: newConfig.preferredProvider ?? this.config.preferredProvider,
      ttsEngine: newConfig.ttsEngine ?? this.config.ttsEngine,
      voicePersona: newConfig.voicePersona ?? this.config.voicePersona,
    };
    this.keyBalancer.setKeys(
      this.config.googleApiKeys,
      this.config.groqApiKeys,
      this.config.nvidiaApiKeys
    );
  }

  public getConfig(): CerberusAgentConfig {
    return { ...this.config };
  }

  public getAvailableGoogleKey(): string | undefined {
    return this.keyBalancer.getAvailableGoogleKey() ?? undefined;
  }

  public resolveContextualEntity(userText: string, activeGameTitle?: string): string {
    if (activeGameTitle?.trim()) {
      this.lastTopicEntity = activeGameTitle.trim();
      return this.lastTopicEntity;
    }

    const explicitMatch =
      /\b(nintendo\s+switch\s*2|switch\s*2|gta\s*(?:6|vi)|grand\s+theft\s+auto\s*(?:6|vi)|zelda[:\s]+ocarina\s+of\s+time(?:\s+remake)?|zelda[:\s]+[a-z0-9\s'-]{3,25}|elden\s+ring(?:\s+nightreign)?|cyberpunk\s*2077|hollow\s+knight[:\s]*silksong|silksong|monster\s+hunter\s+wilds|death\s+stranding\s*2|ghost\s+of\s+yotei|metroid\s+prime\s*4|resident\s+evil\s*9|baldurs?\s+gate\s*3|red\s+dead\s+redemption\s*2|the\s+witcher\s*[34]|bloodborne|sekiro|black\s+myth[:\s]*wukong|hades\s*2|persona\s*[3456]|final\s+fantasy\s*[a-z0-9\s-]{1,15})\b/i.exec(
        userText
      );

    if (explicitMatch) {
      this.lastTopicEntity = explicitMatch[1].trim();
      return this.lastTopicEntity;
    }

    // Verifica texto entre aspas (ex: "Chrono Trigger")
    const quotedMatch = /"([^"]{3,50})"|'([^']{3,50})'/.exec(userText);
    if (quotedMatch) {
      const candidate = (quotedMatch[1] || quotedMatch[2]).trim();
      if (candidate) {
        this.lastTopicEntity = candidate;
        return this.lastTopicEntity;
      }
    }

    // Só herda o jogo/assunto anterior quando a mensagem faz referência anafórica ao contexto
    const isFollowUpReference =
      /\b(dele|dela|nele|nela|nesse|nessa|desse|dessa|esse\s+jogo|este\s+jogo|o\s+jogo|requisitos|como\s+passar|chefe|boss|detonado|walkthrough|fps|roda\s+bem)\b/i.test(
        userText
      );
    if (isFollowUpReference) {
      return this.lastTopicEntity;
    }

    return "";
  }

  public static shouldPerformLiveWebSearch(userText: string): boolean {
    const trimmed = userText.trim();
    if (trimmed.length < 4) return false;
    if (PURE_GREETING_REGEX.test(trimmed)) return false;

    // Comandos slash e pedidos de download/instalação usam diretamente o catálogo interno do cerberus.app
    if (
      /^\/(download|baixar|fontes|sources|instalar|install|jogar|launch|abrir|fechar|close|crossover|wine|switch|nx|controles|gamepad|downloads|fila|biblioteca|library|favoritos|favorites|destaques|home)\b/i.test(
        trimmed
      )
    ) {
      return false;
    }

    if (/\b(baix(ar|e|a)|fazer\s+download|quero\s+baixar|fontes?\s+dispon[íi]vei?s?)\b/i.test(trimmed)) {
      return false;
    }

    // Comandos puramente locais do launcher sem necessidade de busca externa
    const isPureLocalCommand =
      /^(limpar\s+cache|abrir\s+biblioteca|meus\s+jogos\s+instalados|fechar\s+jogo|desinstalar\s+jogo)$/i.test(
        trimmed
      );
    if (isPureLocalCommand) return false;

    // Gatilhos explícitos e implícitos de jogos, consoles, lançamentos, remakes, notícias e fatos atuais
    const hasGamingOrFactIntent =
      /\b(google|internet|web|not[íi]cias?|quando|lan[çc]a(mento|do|r)?|saiu|existe|existir|anunciad[oa]|confirmad[oa]|rumor(es)?|vazamento|leak|trailer|remake|remaster|dlc|expans[ãa]o|atualiza[çc][ãa]o|patch|update|requisitos|pre[çc]o|custa|vale\s+a\s+pena|review|metacritic|ign|polygon|switch\s*2|nintendo|playstation|ps5|ps6|xbox|steam\s+deck|gta|zelda|ocarina|elden\s+ring|silksong|cyberpunk|monster\s+hunter|resident\s+evil|final\s+fantasy|2024|2025|2026|2027|hoje|atualmente|novo|nova|recente)\b/i.test(
        trimmed
      );

    if (hasGamingOrFactIntent) return true;

    // Qualquer pergunta aberta (com '?' ou pronomes interrogativos) com pelo menos 2 palavras aciona busca em tempo real
    const isQuestion =
      trimmed.includes("?") ||
      /\b(qual|quais|como|onde|quem|por\s*que|o\s+que|me\s+fale|me\s+conta|me\s+explica|sabe\s+dizer|tem\s+algum)\b/i.test(
        trimmed
      );

    return isQuestion && trimmed.split(/\s+/).length >= 2;
  }

  protected async cancelAction(title: string, requestId: string): Promise<string> {
    const english = this.config.language === "en-GB";
    const stopped = english ? "Action cancelled." : "Ação cancelada.";
    if (!title) {
      const request = [...this.requests].reverse().find(([id, controller]) =>
        id !== requestId && !controller.signal.aborted);
      if (request && this.stopRequest(request[0])) return stopped;
    }
    if (this.activeInstall && (!title || normalizeGameTitle(this.activeInstall.title).includes(normalizeGameTitle(title)))) {
      this.activeInstall.controller.abort();
      return stopped;
    }
    if (this.pendingInstall && (!title || normalizeGameTitle(this.pendingInstall.title).includes(normalizeGameTitle(title)))) {
      this.pendingInstall = undefined;
      return stopped;
    }
    if (!title && this.pendingDownloadCandidates.length) {
      this.sourceLookupVersion++;
      this.pendingDownloadCandidates = [];
      return stopped;
    }
    const [download, preparation] = await Promise.all([
      import("../tasks/cancel-agent-download"),
      import("../tasks/prepare-game-workflow"),
    ]);
    const tasks = (await preparation.listPreparations()).filter((task) =>
      ["awaiting_choice", "awaiting_confirmation", "downloading", "waiting_for_game_exit"].includes(task.state) &&
      (!title || normalizeGameTitle(task.title).includes(normalizeGameTitle(title))));
    if (tasks.length === 1) {
      const task = await preparation.actOnPreparation({ type: "cancel", taskId: tasks[0].id });
      if (task.state === "cancelled") return stopped;
    }
    const result = tasks.length > 1 ? "ambiguous" : await download.cancelAgentDownload(title);
    if (result === "cancelled") return stopped;
    if (result === "ambiguous") return english ? "Which game do you want to cancel?" : "Qual jogo você quer cancelar?";
    return english ? "I couldn't find a pending action I can cancel." : "Não encontrei uma ação pendente que eu possa cancelar.";
  }

  public async confirmInstallation(id: string, signal?: AbortSignal) {
    const english = this.config.language === "en-GB";
    const pending = this.pendingInstall;
    if (!pending || pending.id !== id) {
      return { ok: false, message: english ? "This installation confirmation has expired." : "Essa confirmação de instalação expirou." };
    }
    this.pendingInstall = undefined;
    const operation = { title: pending.title, controller: new AbortController() };
    this.activeInstall = operation;
    try {
      const { executeAgentInstall } = await import("../tools/agent-game-install.js");
      const installationSignal = signal
        ? AbortSignal.any([signal, operation.controller.signal]) : operation.controller.signal;
      const result = await executeAgentInstall(pending, english, installationSignal);
      this.lastInstallation = { message: result.message, expires: Date.now() + 30_000 };
      return result;
    } finally {
      if (this.activeInstall === operation) this.activeInstall = undefined;
    }
  }
}
