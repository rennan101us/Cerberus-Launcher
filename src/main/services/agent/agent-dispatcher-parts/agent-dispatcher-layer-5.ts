import { randomUUID } from "node:crypto";
import type { CerberusAgentMessage, CerberusSendMessagePayload } from "@types";
import { buildSystemPrompt } from "../persona.js";
import { SecondBrainManager } from "../brain/second-brain-manager.js";
import { LlmProviderCaller } from "../llm-provider-caller.js";
import { parseAgentCancellation } from "../tasks/agent-cancel-intent.js";
import { parsePrepareGameIntent } from "../tasks/prepare-game-intent.js";
import { extractCommandAfterCerberusWakeWord } from "../../../../shared/cerberus-wake-word.js";
import { CompanionStateEngine } from "../brain/companion-state-engine.js";
import { SemanticMemoryStore } from "../brain/semantic-memory-store.js";
import { selectRelevantPlaybooks } from "../skills/playbook-loader.js";
import { CERBERUS_SANDBOX_DTS } from "../sandbox/cerberus-sandbox-types.js";
import { buildCerberusSandboxApi } from "../sandbox/cerberus-sandbox-api.js";
import { AgentHarnessLoop, extractCerberusCodeBlock } from "../harness/agent-harness-loop.js";
import { compactConversationHistory, selectModelTier } from "../harness/model-tier-router.js";
import { CerberusDiagnosticsActions } from "../tools/cerberus-diagnostics-actions.js";
import { CerberusMusicAgentTools } from "../tools/music-tools.js";
import { notifySoundwaveMusicTrack } from "../voice/soundwave-music-bridge.js";
import { McpLiteClient } from "../mcp/mcp-lite-client.js";
import { CerberusAgentDispatcherLayer4 } from "./agent-dispatcher-layer-4";

export class CerberusAgentDispatcherLayer5 extends CerberusAgentDispatcherLayer4 {
  protected async processMessage(
    payload: CerberusSendMessagePayload,
    requestId: string,
    signal: AbortSignal
  ): Promise<CerberusAgentMessage> {
    const conversationVersion = this.conversationVersion;
    let userText = payload.message.trim();
    let userTranscript: string | undefined;

    if (payload.audioBase64) {
      // Zero-Latency STT: se o navegador já capturou a fala via WebSpeech com clareza, evita o round-trip de 1.5s de upload de áudio!
      const hasValidBrowserTranscript =
        userText.length >= 3 && !/^e\s+a[ií][.!?,]*$/i.test(userText);

      if (hasValidBrowserTranscript) {
        userTranscript = userText;
      } else {
        const groqKey = this.keyBalancer.getAvailableGroqKey();
        if (groqKey) {
          try {
            const stt = await LlmProviderCaller.transcribeAudioWithGroq(
              payload.audioBase64,
              this.config.language,
              groqKey
            );
            if (stt) {
              userText = stt;
              userTranscript = stt;
            }
          } catch {}
        }

        if (!userTranscript) {
          const googleKey = this.keyBalancer.getAvailableGoogleKey();
          if (googleKey) {
            try {
              const stt = await LlmProviderCaller.transcribeAudioWithGemini(
                payload.audioBase64,
                this.config.language,
                googleKey
              );
              if (stt) {
                userText = stt;
                userTranscript = stt;
              }
            } catch {}
          }
        }

        if (!userTranscript && userText) {
          userTranscript = userText;
        }
      }

      if (userText) {
        const wake = extractCommandAfterCerberusWakeWord(userText);
        if (wake.matched) {
          userText = wake.commandText;
        }
      }

      if (!userText) {
        return {
          id: randomUUID(),
          role: "assistant",
          content:
            this.config.language === "en-GB"
              ? "I could not hear your voice clearly. Please check your microphone permission and speak again!"
              : "Não consegui captar sua voz com clareza. Fale novamente perto do microfone!",
          timestamp: Date.now(),
          userTranscript: "[Áudio sem voz detectada]",
        };
      }
    }

    const dismissed = () => signal.aborted || conversationVersion !== this.conversationVersion;
    const emptyReply: CerberusAgentMessage = {
      id: randomUUID(), role: "assistant", content: "", timestamp: Date.now(),
    };
    if (dismissed()) return emptyReply;

    const cancellation = parseAgentCancellation(userText);
    if (cancellation !== null) {
      return { ...emptyReply, content: await this.cancelAction(cancellation, requestId), userTranscript };
    }

    const installation = await this.handleInstallation(userText, signal);
    if (dismissed()) return emptyReply;
    if (installation) {
      return { ...emptyReply, ...installation, userTranscript,
        actionCards: payload.chatWindowClosed ? undefined : installation.actionCards };
    }

    const prepareTitle = parsePrepareGameIntent(userText);
    if (prepareTitle !== null) {
      const english = this.config.language === "en-GB";
      let prepareTask: CerberusAgentMessage["prepareTask"];
      let content = english ? "Enter /prepare followed by the game title." : "Digite /preparar seguido do título do jogo.";
      if (prepareTitle.length > 160) {
        content = english ? "Use a title of up to 160 characters." : "Use um título com até 160 caracteres.";
      } else if (prepareTitle) {
        try {
          const { prepareGame } = await import("../tasks/prepare-game-workflow");
          const { preparationView } = await import("../tasks/prepare-game-task");
          prepareTask = preparationView(await prepareGame(prepareTitle));
          content = english ? "Follow the preparation in the task card below." : "Acompanhe a preparação no cartão de tarefa abaixo.";
        } catch {
          content = english ? "I couldn't check the library or catalogue. Try again in a moment." : "Não consegui consultar a biblioteca ou o catálogo. Tente novamente em instantes.";
        }
      }
      return { ...emptyReply, content, userTranscript, prepareTask };
    }

    const downloadResponse = await this.handleDownloadRequest(userText, signal);
    if (dismissed()) return emptyReply;
    if (downloadResponse) {
      return {
        id: randomUUID(), role: "assistant", timestamp: Date.now(), userTranscript,
        ...downloadResponse,
        actionCards: payload.isVoice && payload.chatWindowClosed ? undefined : downloadResponse.actionCards,
      };
    }

    if (dismissed()) return emptyReply;
    const activeTopic = this.resolveContextualEntity(userText, payload.currentGameTitle);
    const gameContext = await SecondBrainManager.getGameContext(activeTopic || payload.currentGameTitle);
    const { cards: actionCards, liveContext } = await this.fetchActionCards(
      payload,
      userText,
      activeTopic,
      signal
    );

    const isExplicitVideoQuery =
      /\b(v[ií]deos?|clipes?|youtube|assisti[rs]|mostr(e|a).*v[ií]deo)\b/i.test(userText);
    const isMusicPlayQuery =
      !isExplicitVideoQuery &&
      /\b(toc(a|ar|ue)|coloc(a|ar|ue)|bota|botar|p[oõ]e|ouvir|escutar|play)\b/i.test(userText) &&
      (/\b(m[uú]sica|som|[aá]lbum|artista|playlist|faixa|banda|cantor|song|track|album|music)\b/i.test(
        userText
      ) ||
        /\b(toc(a|ar|ue)|play)\s+[^\s]{2,}/i.test(userText));

    if (isMusicPlayQuery) {
      const musicQuery = userText
        .replace(
          /^(cerberus[,:\s]+)?(por favor[,:\s]+)?(toc(a|ar|ue)|coloc(a|ar|ue)|bota|botar|p[oõ]e|ouvir|escutar|play)\s+(pra\s+mim\s+)?(a\s+|o\s+|uma\s+|um\s+)?(m[uú]sica|som|faixa|song|track)?\s*/i,
          ""
        )
        .replace(/\b(no\s+cerberus\s*(music|player)?|por\s+favor)\b/gi, "")
        .trim();

      if (musicQuery.length >= 2) {
        const result = await CerberusMusicAgentTools.playQuery(musicQuery);
        if (result.ok) {
          void notifySoundwaveMusicTrack(result.state);
        }
        const replyText = result.message;
        this.history.push({ role: "user", content: userText });
        this.history.push({ role: "assistant", content: replyText });
        if (this.history.length > 12) {
          this.history = this.history.slice(-12);
        }
        return {
          id: randomUUID(),
          role: "assistant",
          content: replyText,
          timestamp: Date.now(),
          userTranscript: payload.chatWindowClosed ? undefined : userTranscript,
        };
      }
    }

    const isVideoQuery = isExplicitVideoQuery;
    const isWalkthroughQuery =
      /^\/(guia|walkthrough|detonado)\b/i.test(userText) ||
      /\b(macetes?|dicas?|guias?|walkthroughs?|detonados?|passo\s+a\s+passo|como\s+(passar|derrotar|matar|vencer|achar|encontrar|resolver)|estrat[eé]gias?|chefes?|boss(es)?|puzzles?|builds?|ign|polygon)\b/i.test(
        userText
      );

    if (isVideoQuery && !isWalkthroughQuery) {
      const firstVideo = actionCards.find((c) => c.type === "youtube" && c.data?.youtubeId);
      const replyText = firstVideo
        ? this.config.language === "en-GB"
          ? `Opening video: ${firstVideo.title}.`
          : `Abrindo o vídeo: ${firstVideo.title}.`
        : this.config.language === "en-GB"
          ? "I couldn't find the video you requested on YouTube."
          : "Não consegui encontrar o vídeo que você pediu no YouTube.";

      this.history.push({ role: "user", content: userText });
      this.history.push({ role: "assistant", content: replyText });
      if (this.history.length > 12) {
        this.history = this.history.slice(-12);
      }

      return {
        id: randomUUID(),
        role: "assistant",
        content: replyText,
        timestamp: Date.now(),
        actionCards: !payload.chatWindowClosed && actionCards.length > 0 ? actionCards : undefined,
        autoOpenPipVideoId: firstVideo?.data.youtubeId,
        userTranscript: payload.chatWindowClosed ? undefined : userTranscript,
      };
    }

    const [companionState, semanticMemories] = await Promise.all([
      CompanionStateEngine.applyTurnUpdate({ userText }).catch(() => null),
      SemanticMemoryStore.searchMemories(userText, 5).catch(() => []),
    ]);
    const statePromptBlock = await CompanionStateEngine.buildStatePromptBlock().catch(
      () => ""
    );
    const playbooksBlock = selectRelevantPlaybooks(userText);
    const tierDecision = selectModelTier({
      userText,
      hasImage: Boolean(payload.imageBase64),
      isVoice: Boolean(payload.isVoice),
    });

    let systemPrompt = buildSystemPrompt(
      this.config.language,
      payload.currentGameTitle || activeTopic || undefined,
      gameContext
    );
    if (statePromptBlock) {
      systemPrompt += `\n\n${statePromptBlock}`;
    }
    if (semanticMemories.length > 0) {
      systemPrompt += `\n\n### MEMÓRIAS SEMÂNTICAS RELEVANTES DO JOGADOR:\n${semanticMemories
        .map((m) => `- [${m.category}] ${m.text}`)
        .join("\n")}`;
    }
    if (playbooksBlock) {
      systemPrompt += `\n\n### PLAYBOOKS ATIVOS SOB DEMANDA:\n${playbooksBlock}`;
    }
    if (liveContext) {
      systemPrompt += `\n\n### ESTADO ATUAL DO LAUNCHER & INTELIGÊNCIA EM TEMPO REAL:\n${liveContext}`;
    }
    systemPrompt +=
      `\n\n### CERBERUS SANDBOX CODE MODE (EXECUÇÃO AUTÔNOMA LOCAL):\n` +
      `Quando precisar executar ações na plataforma (pesquisar catálogo, favoritar, baixar, portar macOS/iOS/Android, reparar jogo, ler logs, mudar ajustes de cor/tema, abrir navegador interno do Big Picture, ver conquistas, salvar memória ou chamar MCP), emita um bloco \`\`\`cerberus-code\`\`\` usando a API abaixo. Para ações destrutivas (desinstalar/apagar), só passe confirmed=true após aceite explícito do jogador.\n` +
      `${CERBERUS_SANDBOX_DTS}`;

    if (payload.isVoice) {
      systemPrompt += `\n\n### MODO CONVERSA POR VOZ COM CONTROLE TOTAL ATIVO:\nO usuário falou com você por microfone. Você TEM PODER TOTAL por voz para listar jogos em destaque, favoritos, horas jogadas, pesquisar catálogos, mudar ajustes de cor, reparar, portar, abrir navegador/YouTube PiP e iniciar downloads e instalações! NUNCA diga que não pode executar algo por voz. Responda em texto corrido fluido e natural para ser lido em voz alta (sem tabelas markdown), concluindo 100% de todas as sentenças até o ponto final.`;
    }
    if (payload.isVoice && payload.chatWindowClosed) {
      systemPrompt += `\n\n### MODO VOZ COM JANELA DE CONVERSA FECHADA (ECONOMIA DE TOKENS):\nA janela de conversa está fechada e o jogador está ouvindo você apenas por voz através do Soundwave flutuante. Na resposta final ao jogador, não gere formatação Markdown visual ou links; entregue apenas a fala direta, completa e natural.`;
    }

    if (dismissed()) return emptyReply;
    const compacted = compactConversationHistory(this.history, 10);
    if (compacted.summary) {
      systemPrompt += `\n\n### HISTÓRICO COMPACTADO DA SESSÃO:\n${compacted.summary}`;
    }
    this.history = [...compacted.recent, { role: "user", content: userText }];

    let rawReply = await this.dispatchToLlm(
      userText,
      systemPrompt,
      payload.imageBase64,
      Boolean(payload.isVoice && tierDecision.tier === "fast"),
      signal
    );

    let sandboxPipVideoId: string | undefined;
    if (rawReply && extractCerberusCodeBlock(rawReply)) {
      const mcpNamespace = await McpLiteClient.buildCodeModeNamespace().catch(
        () => ({})
      );
      const { api, artifacts } = buildCerberusSandboxApi({
        policyMode: ((this.config as any)?.policyMode as "balanced" | "autonomous") || "balanced",
        mcpNamespace,
        readGameLogs: (g, max) => CerberusDiagnosticsActions.readGameLogs(g, max),
        saveMemoryFact: async (fact, cat) => {
          await SemanticMemoryStore.addMemory(fact, cat || "about_player");
          return { ok: true };
        },
        searchMemory: async (q) => {
          const hits = await SemanticMemoryStore.searchMemories(q, 5);
          return hits.map((h) => h.text);
        },
      });

      const harnessResult = await AgentHarnessLoop.run({
        initialLlmOutput: rawReply,
        cerberusApi: api,
        continueWithObservation: async (observationPrompt) => {
          this.history.push({ role: "assistant", content: rawReply });
          this.history.push({ role: "user", content: observationPrompt });
          const next = await this.dispatchToLlm(
            observationPrompt,
            systemPrompt,
            artifacts.capturedImageBase64 || payload.imageBase64,
            false,
            signal
          );
          rawReply = next;
          return next;
        },
      });

      rawReply = harnessResult.finalText || rawReply;
      if (artifacts.actionCards.length > 0) {
        actionCards.push(...artifacts.actionCards);
      }
      if (artifacts.autoOpenPipVideoId) {
        sandboxPipVideoId = artifacts.autoOpenPipVideoId;
      }
    }

    let replyText = rawReply;
    if (!replyText) {
      replyText =
        this.config.language === "en-GB"
          ? "My circuits wander through silent shadows. Please configure a valid Google Gemini, Groq or NVIDIA key in the settings so I may awaken."
          : "Minhas conexões residem na penumbra. Por favor, adicione uma chave gratuita do Google Gemini, Groq ou NVIDIA NIM nas configurações para que eu possa despertar.";
    }

    if (dismissed()) return emptyReply;
    this.history.push({ role: "assistant", content: replyText });

    // Salva aprendizados no Segundo Cérebro e no Photoboard quando há imagem analisada
    const topicToSave = payload.currentGameTitle || activeTopic;
    if (topicToSave && userText.length > 12) {
      void SecondBrainManager.saveGameNote(
        topicToSave,
        `Q: ${userText.slice(0, 100)} | A: ${replyText.slice(0, 140)}`
      );
    }
    if (payload.imageBase64 && replyText) {
      void SemanticMemoryStore.addPhotoboardEntry(
        replyText.slice(0, 260),
        topicToSave || undefined
      );
    }

    const autoOpenPip =
      sandboxPipVideoId ||
      ((payload.isVoice || isVideoQuery) && actionCards.length > 0
        ? actionCards.find((c) => c.type === "youtube")?.data.youtubeId
        : undefined);

    return {
      id: randomUUID(),
      role: "assistant",
      content: replyText,
      timestamp: Date.now(),
      channel: payload.channel,
      mood: companionState?.mood,
      actionCards: !payload.chatWindowClosed && actionCards.length > 0 ? actionCards : undefined,
      autoOpenPipVideoId: autoOpenPip,
      userTranscript: payload.chatWindowClosed ? undefined : userTranscript,
    };
  }
}
