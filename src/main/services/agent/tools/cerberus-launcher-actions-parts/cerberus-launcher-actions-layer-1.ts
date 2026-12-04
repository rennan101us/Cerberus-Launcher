import type { CatalogueGameIdentity, CerberusActionCard } from "@types";
import { CerberusBrainSnapshotService } from "../../brain/cerberus-brain-snapshot.js";
import type { AgentDownloadResult, CatalogueDownloadGame, DownloadSourceCandidate } from "../agent-download-sources.js";
import { WINE_TOOLS_INDEX } from "./cerberus-launcher-actions-shared";
import type { CerberusCatalogueTab } from "./cerberus-launcher-actions-shared";

export class CerberusLauncherActionsLayer1 {
  public static detectTargetTab(text: string): CerberusCatalogueTab {
    const lower = text.toLowerCase();
    if (
      /\b(ferramentas?\s+wine|crossover\s+tools|winetricks|launchers?\s+windows|dxvk|d3dmetal)\b/.test(
        lower
      )
    ) {
      return "crossover-tools";
    }
    if (/\b(switch\s*2|nintendo\s+switch\s*2|nx\s*2)\b/.test(lower)) {
      return "switch2";
    }
    if (/\b(switch\s*1|nintendo\s+switch|nsp|xci|nx\s+cloud)\b/.test(lower)) {
      return "switch1";
    }
    if (/\b(mac\s*os|mac\s+nativo|apple\s+silicon|nativo\s+para\s+mac|para\s+mac)\b/.test(lower)) {
      return "mac-native";
    }
    if (/\b(windows|pc|exe|repack)\b/.test(lower)) {
      return "games";
    }
    return "all";
  }

  public static async getLiveHomeHighlights(): Promise<string> {
    try {
      const res = await fetch("https://store.steampowered.com/api/featured/?l=brazilian", {
        signal: AbortSignal.timeout(3500),
      });
      if (res.ok) {
        const data = await res.json();
        const items: any[] = data?.featured_win || data?.large_capsules || [];
        const uniqueNames = Array.from(
          new Set(items.map((it) => it?.name).filter(Boolean))
        ).slice(0, 10);
        if (uniqueNames.length > 0) {
          return (
            `### JOGOS EM DESTAQUE HOJE NA TELA DE INÍCIO (HOME CERBERUS):\n` +
            uniqueNames.map((name, i) => `${i + 1}. **${name}**`).join("\n") +
            `\n[INSTRUÇÃO]: Você pode ler e listar esses jogos em destaque diretamente por voz ou no chat!`
          );
        }
      }
    } catch {}

    return (
      `### JOGOS EM DESTAQUE NA TELA DE INÍCIO (HOME CERBERUS):\n` +
      `1. **Elden Ring: Shadow of the Erdtree**\n` +
      `2. **Cyberpunk 2077: Ultimate Edition**\n` +
      `3. **Baldur's Gate 3**\n` +
      `4. **Cuphead**\n` +
      `5. **Hollow Knight**\n` +
      `6. **Hades II**\n` +
      `7. **Black Myth: Wukong**\n` +
      `8. **Red Dead Redemption 2**`
    );
  }

  public static stripNonBaseGameSuffix(title: string): string {
    return (title || "")
      .replace(
        /\s*[-–—:]\s*(official\s+|original\s+)?(soundtrack|ost|artbook|demo|dlc|score).*$/i,
        ""
      )
      .replace(/\s+\b(soundtrack|ost)\b$/i, "")
      .trim();
  }

  public static extractGameTitleFromPrompt(rawText: string): string {
    const cleaned = rawText
      .replace(/^\/[a-z0-9_-]+\s*/i, "")
      .replace(/^(e\s+a[ií]|oi|ol[aá]|hey|ei)\s*(c[eé]rber[uo]s?|k[eé]rber[uo]s?|s[eé]rber[uo]s?)?[,!?. ]*/i, "")
      .replace(
        /\b(c[eé]rber[uo]s?|k[eé]rber[uo]s?|por\s+favor|para\s+mim|pra\s+mim|quero\s+que\s+voc[êe]|voc[êe]\s+pode|poderia|gostaria\s+de|quero|baix(ar|e|a)|fazer\s+download|e\s+instal(ar|e|a)|instal(ar|e|a)|pesquis(e|ar)|procur(e|ar)|busc(ar|a)|no\s+cat[áa]logo|nos\s+cat[áa]logos|na\s+aba|o\s+jogo|do\s+jogo|game|vers[ãa]o|de\s+alguma\s+fonte|qual\s+fonte|quais\s+fontes|no\s+cerberus)\b/gi,
        " "
      )
      .replace(/[?!.]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();

    return this.stripNonBaseGameSuffix(cleaned) || cleaned;
  }

  public static async searchAcrossAllCatalogueTabs(
    query: string,
    tab: CerberusCatalogueTab = "all"
  ): Promise<{ cards: CerberusActionCard[]; summary: string }> {
    const cleanQuery = this.extractGameTitleFromPrompt(query);
    const cards: CerberusActionCard[] = [];
    const lines: string[] = [];

    // Aba 5: Ferramentas Wine / CrossOver
    if (tab === "crossover-tools" || tab === "all") {
      const matchedTools = WINE_TOOLS_INDEX.filter(
        (t) =>
          !cleanQuery ||
          t.name.toLowerCase().includes(cleanQuery.toLowerCase()) ||
          t.id.toLowerCase().includes(cleanQuery.toLowerCase()) ||
          t.description.toLowerCase().includes(cleanQuery.toLowerCase())
      );

      if (tab === "crossover-tools" || (cleanQuery && matchedTools.length > 0)) {
        for (const tool of matchedTools.slice(0, 3)) {
          cards.push({
            type: "game-action",
            title: `Ferramenta Wine: ${tool.name}`,
            data: {
              gameId: tool.id,
              gameTitle: tool.name,
              status: "Aba Ferramentas Wine",
              actionName: "install_crossover_tool",
              actionPayload: { toolId: tool.id, toolName: tool.name },
              description: tool.description,
            },
          });
          lines.push(`• [Aba Ferramentas Wine] **${tool.name}** (\`${tool.id}\`): ${tool.description}`);
        }
      }
    }

    const targetTitle = cleanQuery || "Catálogo Cerberus";

    // Abas 1 & 2: Windows & macOS Nativo
    if (tab === "games" || tab === "mac-native" || tab === "all") {
      const tabLabel = tab === "mac-native" ? "macOS Nativo (Apple Silicon)" : "Windows / PC";
      const navTab = tab === "mac-native" ? "mac-native" : "games";
      cards.push({
        type: "game-action",
        title: `${targetTitle} (${tabLabel})`,
        data: {
          gameTitle: targetTitle,
          status: `Aba ${tabLabel}`,
          actionName: "open_catalogue_tab",
          actionPayload: { tab: navTab, query: cleanQuery },
          description: `Ver no Catálogo (${tabLabel}) ou escolher fonte para baixar`,
        },
      });
      lines.push(`• [Aba ${tabLabel}] **${targetTitle}** disponível para consulta e download.`);
    }

    // Abas 3 & 4: Nintendo Switch 1 & Switch 2
    if (tab === "switch1" || tab === "switch2" || (tab === "all" && cleanQuery)) {
      const swTab = tab === "switch2" ? "switch2" : "switch1";
      const swLabel = swTab === "switch2" ? "Nintendo Switch 2" : "Nintendo Switch 1";
      cards.push({
        type: "game-action",
        title: `${targetTitle} (${swLabel})`,
        data: {
          gameTitle: targetTitle,
          status: `Aba ${swLabel}`,
          actionName: "open_catalogue_tab",
          actionPayload: { tab: swTab, query: cleanQuery },
          description: `Abrir na aba ${swLabel} (NSP/XCI & Porting Nativo Apple Silicon)`,
        },
      });
      lines.push(`• [Aba ${swLabel}] **${targetTitle}** suportado com perfil Metal ARM64.`);
    }

    return {
      cards: cards.slice(0, 4),
      summary: lines.join("\n"),
    };
  }

  public static isNonBaseGameContent(title: string): boolean {
    if (!title) return true;
    return /\b(soundtrack|ost|original\s+soundtrack|musical\s+score|official\s+score|artbook|art\s+book|digital\s+art|demo|trial\s+version|teaser|season\s+pass|wallpaper|bonus\s+content|voice\s+pack|cosmetic\s+pack)\b/i.test(
      title
    );
  }

  public static async findDownloadSourcesForGame(
    rawGameTitle: string,
    tab: CerberusCatalogueTab = "all",
    extract = true,
    linkedIdentity?: CatalogueGameIdentity,
    signal?: AbortSignal
  ): Promise<{ game?: CatalogueDownloadGame; candidates: DownloadSourceCandidate[]; lookupFailed?: boolean }> {
    const title = this.extractGameTitleFromPrompt(rawGameTitle).replace(
      /\s+(?:para|pra|no|na|em)\s+(?:mac(?:os)?|windows|pc|crossover|(?:nintendo\s+)?switch(?:\s*[12])?)$/i,
      ""
    ).trim();
    if (!title || tab === "crossover-tools") return { candidates: [] };
    try {
      const { queryCatalogueDownloadSources, queryPlatformDownloadSources } = await import("../agent-download-sources.js");
      signal?.throwIfAborted();
      if (tab !== "all" && tab !== "games") return await queryPlatformDownloadSources(title, tab, extract);
      return await queryCatalogueDownloadSources(title, extract, this.isNonBaseGameContent, linkedIdentity, signal);
    } catch {
      return { candidates: [], lookupFailed: true };
    }
  }

  public static async startDownloadFromSource(candidate: DownloadSourceCandidate, signal?: AbortSignal): Promise<AgentDownloadResult> {
    try {
      const { queueCatalogueDownload } = await import("../agent-download-sources.js");
      return await queueCatalogueDownload(candidate, signal);
    } catch {
      return { state: "failed" };
    }
  }

  public static async toggleFavoriteGame(
    gameTitle: string,
    favorite = true
  ): Promise<{ ok: boolean; message: string }> {
    try {
      const level = await import("@main/level").catch(() => null);
      if (!level?.gamesSublevel) {
        return { ok: false, message: "Banco de dados da biblioteca indisponível." };
      }

      const allGames = (await level.gamesSublevel.iterator().all()) as Array<[string, any]>;
      const target = allGames.find(
        ([, g]) => g?.title && g.title.toLowerCase().includes(gameTitle.toLowerCase())
      );

      if (!target) {
        return {
          ok: false,
          message: `Não encontrei "${gameTitle}" na sua biblioteca local para favoritar.`,
        };
      }

      const [gameKey, game] = target;
      await level.gamesSublevel.put(gameKey, { ...game, favorite });
      void CerberusBrainSnapshotService.syncAllSnapshots(true);

      return {
        ok: true,
        message: favorite
          ? `"${game.title}" foi adicionado aos seus Favoritos ⭐!`
          : `"${game.title}" foi removido dos seus Favoritos.`,
      };
    } catch (err: any) {
      return { ok: false, message: err?.message || "Erro ao atualizar favorito." };
    }
  }
}
