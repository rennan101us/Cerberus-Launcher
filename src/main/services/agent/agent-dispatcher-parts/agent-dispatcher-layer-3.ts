import type { CerberusActionCard, CerberusSendMessagePayload } from "@types";
import { SecondBrainManager } from "../brain/second-brain-manager.js";
import { CerberusBrainSnapshotService } from "../brain/cerberus-brain-snapshot.js";
import { CerberusToolsEngine } from "../tools/cerberus-tools-engine.js";
import { CerberusLauncherActions } from "../tools/cerberus-launcher-actions.js";
import { CerberusTaskOrchestrator } from "../tasks/cerberus-task-orchestrator.js";
import { CerberusAiBrowserService } from "../tools/cerberus-ai-browser.js";
import { WebSearchHelper } from "../tools/web-search.js";
import { CerberusAgentDispatcherLayer2 } from "./agent-dispatcher-layer-2";

export class CerberusAgentDispatcherLayer3 extends CerberusAgentDispatcherLayer2 {
  protected async fetchActionCards(
    payload: CerberusSendMessagePayload,
    userText: string,
    activeTopic: string,
    signal: AbortSignal
  ): Promise<{ cards: CerberusActionCard[]; liveContext?: string; hasLiveWebFacts: boolean }> {
    const cards: CerberusActionCard[] = [];
    const contextBlocks: string[] = [];
    let hasLiveWebFacts = false;
    const textLower = userText.toLowerCase();
    const gameTitle = payload.currentGameTitle || activeTopic || "";

    try {
      // 1. Aprendizado Autobiográfico de Longo Prazo (Long-Term Memory 2.0) + RAG Local não-bloqueante
      const learnedFact = await SecondBrainManager.extractAndSavePlayerFacts(userText);
      if (learnedFact) {
        contextBlocks.push(`### NOVA PREFERÊNCIA GRAVADA NA MEMÓRIA DE LONGO PRAZO:\n${learnedFact}`);
      }

      // Sincroniza snapshots em background sem bloquear a resposta de voz/texto
      void CerberusBrainSnapshotService.syncAllSnapshots();
      const ragSnapshots = await SecondBrainManager.getRelevantLiveSnapshots(userText);
      signal.throwIfAborted();
      if (ragSnapshots) {
        contextBlocks.push(`### SNAPSHOTS RAG EM TEMPO REAL DO CERBERUS.APP (.MD):\n${ragSnapshots}`);
      }

      // 1.2. Favoritar ou Desfavoritar Jogo por Comando
      const isUnfavoriteCmd = /\b(desfavorit(ar|e)|remover\s+d[eo]s?\s+favoritos)\b/i.test(userText);
      const isFavoriteCmd =
        !isUnfavoriteCmd &&
        /\b(favorit(ar|e)|adicionar\s+aos?\s+favoritos|colocar\s+nos?\s+favoritos)\b/i.test(userText);
      if ((isFavoriteCmd || isUnfavoriteCmd) && gameTitle) {
        const favRes = await CerberusLauncherActions.toggleFavoriteGame(gameTitle, isFavoriteCmd);
        contextBlocks.push(`### AÇÃO DE FAVORITOS:\n${favRes.message}`);
      }

      // 1.3. Inventário / Status da Biblioteca / Favoritos / Horas Jogadas (executado sob demanda ou via /biblioteca /favoritos)
      const isInventoryQuery =
        /^\/(biblioteca|library|favoritos|favorites)\b/i.test(userText) ||
        /\b(invent[aá]rio|biblioteca|jogos.*instalados|jogos.*baixados|o que tenho|meus jogos|dispon[íi]vei?s?|favorit[oa]s?|quantas\s+horas|horas\s+de\s+jogo|tempo\s+de\s+jogo|mais\s+jogad[oa]s?)\b/i.test(
          userText
        );
      if (isInventoryQuery) {
        const inventory = await CerberusToolsEngine.getLibraryInventory();
        if (inventory.summaryText) {
          contextBlocks.push(inventory.summaryText);
        }
        cards.push({
          type: "library-status",
          title: "Biblioteca, Favoritos & Horas de Jogo",
          data: { description: inventory.summaryText },
        });
      }

      // 1.4. Desktop Control: Iniciar / Abrir Jogo Instalado (/jogar) ou Fechar Jogo em Execução (/fechar)
      const isCloseGameCmd =
        /^\/(fechar|close)\b/i.test(userText) ||
        /\b(fech(ar|e)\s+o\s+jogo|encerr(ar|e)\s+o\s+jogo|sair\s+do\s+jogo)\b/i.test(userText);
      const isLaunchGameCmd =
        !isCloseGameCmd &&
        (/^\/(jogar|launch|abrir)\b/i.test(userText) ||
          /\b(abr(ir|a)\s+o\s+jogo|inici(ar|e)\s+o\s+jogo|quero\s+jogar|rod(ar|e)\s+o\s+jogo)\b/i.test(userText));
      if ((isLaunchGameCmd || isCloseGameCmd) && (gameTitle || userText.length > 6)) {
        const target =
          CerberusLauncherActions.extractGameTitleFromPrompt(userText) || gameTitle;
        if (target) {
          const launchRes = await CerberusLauncherActions.launchOrCloseInstalledGame(
            target,
            isCloseGameCmd ? "close" : "launch"
          );
          contextBlocks.push(`### CONTROLE DESKTOP DE JOGO:\n${launchRes.message}`);
          if (launchRes.card) cards.push(launchRes.card);
        }
      }

      // 1.5. Centro de Tarefas Autônomas (Task Execution Status)
      if (/\b(tarefas?\s+aut[ôo]nomas?|status\s+das?\s+tarefas?|centro\s+de\s+tarefas|fila\s+de\s+tarefas)\b/i.test(userText)) {
        const tasksSummary = CerberusTaskOrchestrator.formatTasksSummary();
        contextBlocks.push(`### CENTRO DE TAREFAS AUTÔNOMAS DA CERBERUS:\n${tasksSummary}`);
        for (const t of CerberusTaskOrchestrator.getActiveTasks().slice(0, 2)) {
          cards.push(CerberusTaskOrchestrator.toActionCard(t));
        }
      }

      // 1.6. AI Browser Integrado da Cerberus
      if (/\b(abr(ir|a)\s+(no\s+)?navegador|ai\s+browser|navegador\s+da\s+cerberus)\b/i.test(userText)) {
        const urlMatch = /https?:\/\/[^\s"'<>]+/i.exec(userText);
        const targetUrl =
          urlMatch?.[0] ||
          `https://duckduckgo.com/?q=${encodeURIComponent((gameTitle || userText).trim())}`;
        CerberusAiBrowserService.openInteractiveBrowser(
          targetUrl,
          `Cerberus AI Browser • ${gameTitle || "Pesquisa"}`
        );
        contextBlocks.push(
          `### AI BROWSER EXECUTADO:\nJanela do Cerberus AI Browser aberta em ${targetUrl} com bloqueador de anúncios ativo.`
        );
      }

      const isCatalogueSearchQuery =
        /\b(pesquis(e|ar)|procur(e|ar)|busc(ar|a)|encontr(ar|e)|cat[áa]logo|aba\s+(windows|mac|switch|ferramentas)|ferramentas?\s+wine)\b/i.test(
          userText
        );

      const targetTab = CerberusLauncherActions.detectTargetTab(userText);

      if (isCatalogueSearchQuery || targetTab === "crossover-tools") {
        const queryClean =
          CerberusLauncherActions.extractGameTitleFromPrompt(userText) || gameTitle;
        const [localMatches, multiTabMatches] = await Promise.all([
          CerberusToolsEngine.searchCatalogue(queryClean),
          CerberusLauncherActions.searchAcrossAllCatalogueTabs(queryClean, targetTab),
        ]);
        cards.push(...localMatches.slice(0, 2), ...multiTabMatches.cards.slice(0, 3));
        if (multiTabMatches.summary) {
          contextBlocks.push(`### RESULTADOS DO CATÁLOGO MULTI-ABA:\n${multiTabMatches.summary}`);
        }
      }

      // 2.1. Ver Tela de Downloads / Fila Atual (/downloads, /fila)
      if (
        /^\/(downloads|fila)\b/i.test(userText) ||
        /\b(meus\s+downloads|ver\s+downloads|fila\s+de\s+downloads|como\s+est[ãa]o\s+os\s+downloads)\b/i.test(
          userText
        )
      ) {
        cards.push({
          type: "game-action",
          title: "Gerenciador de Downloads & Instaladores",
          data: {
            gameTitle: "Downloads Cerberus",
            status: "Fila Ativa",
            actionName: "open_downloads",
            description: "Abrir tela de Downloads para gerenciar pacotes e instaladores",
          },
        });
      }

      // 2.2. Destaques da Tela de Início (/destaques, /home, /noticias)
      if (
        /^\/(destaques|home|noticias)\b/i.test(userText) ||
        /\b(tela\s+de\s+in[íi]cio|destaques?|featured|jogos?\s+em\s+destaque|gr[áa]tis\s+na\s+epic|mais\s+vendidos|em\s+alta)\b/i.test(
          userText
        )
      ) {
        const liveHighlights = await CerberusLauncherActions.getLiveHomeHighlights();
        contextBlocks.push(liveHighlights);
        cards.push({
          type: "game-action",
          title: "Tela de Início (Destaques & Jogos Grátis)",
          data: {
            gameTitle: "Home Cerberus",
            status: "Feeds Atualizados",
            actionName: "open_home",
            description: "Navegar para a Tela de Início do Cerberus",
          },
        });
      }

      // 3. Otimização CrossOver (/crossover, /wine)
      const isCrossOverQuery =
        /^\/(crossover|wine)\b/i.test(userText) ||
        /\b(crossover|garrafa|bottle|d3dmetal|dxvk|msync|esync|otimi(zar|ze|zação))\b/i.test(
          userText
        );
      if (isCrossOverQuery && (gameTitle || textLower.includes("jogo") || /^\/(crossover|wine)\b/i.test(userText))) {
        const target =
          CerberusLauncherActions.extractGameTitleFromPrompt(userText) || gameTitle || "Jogo Atual";
        const { card } = await CerberusToolsEngine.optimizeCrossOverConfig(target);
        cards.push(card);
      }

      // 4. Switch 1 & 2 (/switch, /nx)
      const isSwitchSlash = /^\/(switch|nx)\b/i.test(userText);
      const isSwitchPortQuery =
        /\b(port(ar|e)?)\b/i.test(userText) &&
        /\b(switch|nx|ios|ipad|android|mac|macapp)\b/i.test(userText);
      if (isSwitchPortQuery) {
        const target = gameTitle || "Nintendo Switch Game";
        const platform = textLower.includes("android")
          ? "android"
          : textLower.includes("ios") || textLower.includes("ipad")
            ? "ios"
            : "macApp";
        cards.push(await CerberusToolsEngine.prepareSwitchPort(target, platform));
      } else if (
        isSwitchSlash ||
        (/\b(switch|nxnative|yuzu|ryujinx|emula(dor|ção))\b/i.test(userText) &&
          /\b(configur|otimiz|rodar|fps|perfil|emula)\b/i.test(userText))
      ) {
        const target =
          CerberusLauncherActions.extractGameTitleFromPrompt(userText) ||
          gameTitle ||
          "Nintendo Switch Game";
        const { card } = await CerberusToolsEngine.optimizeSwitchRuntime(target);
        cards.push(card);
      }

      // 5. Configuração de Controles (/controles, /gamepad)
      const isControlsQuery =
        /^\/(controles|gamepad)\b/i.test(userText) ||
        /\b(control(e|es)|gamepad|joystick|teclado|keybinds?|bot(ões|ao))\b/i.test(userText);
      if (isControlsQuery) {
        const device = textLower.includes("teclado") ? "keyboard" : "gamepad";
        cards.push(await CerberusToolsEngine.configureControls(gameTitle || "Jogo Atual", device));
      }

      // 6. Desinstalação de Jogo
      const isUninstallQuery =
        /\b(desinstal(ar|e)|remover.*jogo|apagar.*jogo)\b/i.test(userText);
      if (isUninstallQuery && gameTitle) {
        cards.push(await CerberusToolsEngine.requestGameUninstall(gameTitle));
      }

      // 7. Walkthroughs Textuais (/guia, /walkthrough, /detonado) + Vídeos do YouTube (PiP)
      const isVideoQuery =
        /\b(v[ií]deos?|youtube|assisti[rs]|mostr(e|a).*v[ií]deo)\b/i.test(userText);
      const isWalkthroughQuery =
        /^\/(guia|walkthrough|detonado)\b/i.test(userText) ||
        /\b(macetes?|dicas?|guias?|walkthroughs?|detonados?|passo\s+a\s+passo|como\s+(passar|derrotar|matar|vencer|achar|encontrar|resolver)|estrat[eé]gias?|chefes?|boss(es)?|puzzles?|builds?|ign|polygon)\b/i.test(
          userText
        );

      if (isWalkthroughQuery || isVideoQuery) {
        const targetGame = gameTitle || WebSearchHelper.optimizeSearchQuery(userText);
        const tasks: Array<Promise<void>> = [];

        if (isWalkthroughQuery) {
          tasks.push(
            CerberusToolsEngine.searchWalkthroughWithContext(targetGame, userText).then(
              ({ cards: guideCards, guidesContext }) => {
                cards.push(...guideCards.slice(0, 2));
                if (guidesContext) {
                  hasLiveWebFacts = true;
                  contextBlocks.push(
                    `### WALKTHROUGHS & GUIAS OFICIAIS (IGN WIKIS / POLYGON / FONTES CONFIÁVEIS):\n${guidesContext}`
                  );
                }
              }
            )
          );
        }

        // Busca vídeos de walkthrough no YouTube tanto para pedidos de vídeo quanto para pedidos de walkthrough/detonado
        tasks.push(
          CerberusToolsEngine.searchYouTube(targetGame, userText).then((ytCards) => {
            cards.push(...ytCards.slice(0, 2));
            if (ytCards.length > 0) {
              contextBlocks.push(
                `### VÍDEO ENCONTRADO (PLAYER PIP AUTOMÁTICO):\nO vídeo "${ytCards[0].title}" já foi encontrado e será aberto automaticamente no player PiP do Cerberus. NUNCA diga que não pode exibir, abrir ou reproduzir vídeos.`
              );
            }
          })
        );

        await Promise.allSettled(tasks);
      }

      // 8. Inteligência em Tempo Real Multi-Fonte (Google News RSS + Wikipedia + Steam + DuckDuckGo)
      if (CerberusAgentDispatcherLayer3.shouldPerformLiveWebSearch(userText)) {
        const optimizedQuery = WebSearchHelper.optimizeSearchQuery(userText, gameTitle);
        const searchPromise = WebSearchHelper.searchWeb(optimizedQuery, payload.isVoice ? 3 : 6);
        const webResults = payload.isVoice
          ? await Promise.race([
              searchPromise,
              new Promise<never[]>((resolve) => setTimeout(() => resolve([]), 1500)),
            ])
          : await searchPromise;

        if (webResults.length > 0) {
          hasLiveWebFacts = true;
          const formattedFacts = WebSearchHelper.formatResultsForPrompt(webResults);
          contextBlocks.push(
            `### FATOS EM TEMPO REAL DA WEB & NOTÍCIAS (GOOGLE NEWS / WIKIPEDIA / STEAM):\n` +
              `Query pesquisada: "${optimizedQuery}"\n` +
              `${formattedFacts}\n` +
              `[INSTRUÇÃO OBRIGATÓRIA]: Utilize os fatos datados acima como verdade atual absoluta. Nunca diga que um console ou jogo listado acima não existe.`
          );
        }
      }
    } catch {
      // Ignora falhas nas ferramentas opcionais para não interromper a resposta
    }

    return {
      cards,
      liveContext: contextBlocks.length > 0 ? contextBlocks.join("\n\n") : undefined,
      hasLiveWebFacts,
    };
  }
}
