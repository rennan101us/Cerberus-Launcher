import type { CerberusActionCard, Game } from "@types";
import { YouTubeSearchHelper } from "../youtube-search.js";
import type { LibraryInventorySummary } from "./cerberus-tools-engine-shared";

export class CerberusToolsEngineLayer1 {
  protected static mockSublevels?: {
    gamesSublevel?: { iterator: () => { all: () => Promise<Array<[string, Game]>> } };
    downloadsSublevel?: { iterator: () => { all: () => Promise<Array<[string, { status: string; progress?: number }]>> } };
  };

  public static setMockSublevels(mocks?: typeof this.mockSublevels): void {
    this.mockSublevels = mocks;
  }

  protected static async getSublevels() {
    if (this.mockSublevels) return this.mockSublevels;
    try {
      const level = await import("@main/level").catch(() => null);
      return { gamesSublevel: level?.gamesSublevel, downloadsSublevel: level?.downloadsSublevel };
    } catch {
      return { gamesSublevel: null, downloadsSublevel: null };
    }
  }

  public static async getLibraryInventory(): Promise<LibraryInventorySummary> {
    try {
      const { gamesSublevel, downloadsSublevel } = await this.getSublevels();
      if (!gamesSublevel || !downloadsSublevel) {
        return { installedGames: [], downloadingGames: [], libraryGames: [], summaryText: "Biblioteca Cerberus pronta para sincronização." };
      }

      const allEntries = (await gamesSublevel.iterator().all()) as Array<[string, any]>;
      const allDownloads = (await downloadsSublevel.iterator().all()) as Array<[string, any]>;
      const downloadsMap = new Map<string, any>(allDownloads);

      const installedGames: Array<{ title: string; shop: string; id: string; exePath?: string }> = [];
      const downloadingGames: Array<{ title: string; progress: number; status: string }> = [];
      const libraryGames: Array<{ title: string; shop: string; id: string }> = [];
      const favoriteTitles: string[] = [];
      let totalPlaytimeMs = 0;

      for (const [key, game] of allEntries) {
        if (game.isDeleted) continue;
        const dl = downloadsMap.get(key);
        totalPlaytimeMs += Number(game.playTimeInMilliseconds) || 0;
        if (game.favorite && game.title) {
          favoriteTitles.push(game.title);
        }

        if (dl && (dl.status === "active" || dl.status === "paused")) {
          downloadingGames.push({ title: game.title, progress: Math.round((dl.progress ?? 0) * 100), status: dl.status });
        }

        if (game.executablePath) {
          installedGames.push({ title: game.title, shop: game.shop, id: game.objectId || key, exePath: game.executablePath });
        } else {
          libraryGames.push({ title: game.title, shop: game.shop, id: game.objectId || key });
        }
      }

      const totalHours = (totalPlaytimeMs / 3_600_000).toFixed(1);
      const summaryParts = [
        `Biblioteca Cerberus: ${installedGames.length} instalados e prontos para jogar, ` +
        `${downloadingGames.length} em download, ${libraryGames.length} adicionais no acervo (${totalHours}h jogadas no total, ${favoriteTitles.length} favoritos).`,
      ];

      if (favoriteTitles.length > 0) {
        summaryParts.push(`Favoritos ⭐: ${favoriteTitles.slice(0, 8).join(", ")}`);
      }

      if (installedGames.length > 0) {
        summaryParts.push(
          `Prontos para jogar: ${installedGames.slice(0, 5).map((g) => g.title).join(", ")}` +
          (installedGames.length > 5 ? ` e mais ${installedGames.length - 5}...` : "")
        );
      }
      if (downloadingGames.length > 0) {
        summaryParts.push(`Em andamento: ${downloadingGames.map((d) => `${d.title} (${d.progress}%)`).join(", ")}`);
      }

      return { installedGames, downloadingGames, libraryGames, summaryText: summaryParts.join("\n") };
    } catch {
      return { installedGames: [], downloadingGames: [], libraryGames: [], summaryText: "Não foi possível carregar a biblioteca local no momento." };
    }
  }

  public static async searchCatalogue(query: string): Promise<CerberusActionCard[]> {
    const q = query.toLowerCase().trim();
    if (!q) return [];

    try {
      const { gamesSublevel } = await this.getSublevels();
      if (!gamesSublevel) return [];

      const allEntries = (await gamesSublevel.iterator().all()) as Array<[string, any]>;
      const matches: CerberusActionCard[] = [];

      for (const [key, game] of allEntries) {
        if (game.title && game.title.toLowerCase().includes(q)) {
          const isInstalled = Boolean(game.executablePath);
          matches.push({
            type: "game-action",
            title: game.title,
            data: {
              gameId: game.objectId || key,
              gameTitle: game.title,
              shop: game.shop,
              status: isInstalled ? "Instalado" : "Disponível para Download",
              actionName: isInstalled ? "play" : "download",
              description: isInstalled
                ? "Jogo pronto para iniciar no macOS"
                : "Disponível para download e instalação",
            },
          });
          if (matches.length >= 4) break;
        }
      }

      return matches;
    } catch {
      return [];
    }
  }

  public static async optimizeCrossOverConfig(gameTitle: string): Promise<{
    graphicsBackend: "d3dmetal" | "dxvk";
    syncMode: "msync" | "esync";
    retinaMode: boolean;
    card: CerberusActionCard;
  }> {
    const lower = gameTitle.toLowerCase();
    const isDirectX12Heavy =
      lower.includes("cyberpunk") ||
      lower.includes("elden") ||
      lower.includes("witcher") ||
      lower.includes("spider-man") ||
      lower.includes("baldurs");

    const graphicsBackend = isDirectX12Heavy ? "d3dmetal" : "dxvk";
    const syncMode = "msync";
    const retinaMode = false;

    const card: CerberusActionCard = {
      type: "crossover-config",
      title: `CrossOver: Otimizado para ${gameTitle}`,
      data: {
        gameTitle,
        description: `Backend Gráfico: ${graphicsBackend.toUpperCase()} | Sincronia: ${syncMode.toUpperCase()} (Apple Silicon)`,
        actionName: "apply_crossover_config",
        actionPayload: { gameTitle, graphicsBackend, syncMode, retinaMode },
      },
    };

    return { graphicsBackend, syncMode, retinaMode, card };
  }

  public static async optimizeSwitchRuntime(gameTitle: string): Promise<{
    resolutionScale: number;
    astcDecoding: "gpu" | "cpu";
    threads: number;
    card: CerberusActionCard;
  }> {
    const card: CerberusActionCard = {
      type: "crossover-config",
      title: `Switch 1 & 2: Perfil Nativo para ${gameTitle}`,
      data: {
        gameTitle,
        description: "Resolução nativa 1080p/4K Apple Silicon Metal, ASTC decodificado na GPU e 8 threads ARM64.",
        actionName: "apply_switch_config",
        actionPayload: { gameTitle, resolutionScale: 1, astcDecoding: "gpu", threads: 8 },
      },
    };

    return { resolutionScale: 1, astcDecoding: "gpu", threads: 8, card };
  }

  public static async configureControls(
    gameTitle: string,
    deviceType: "gamepad" | "keyboard" = "gamepad"
  ): Promise<CerberusActionCard> {
    return {
      type: "controller-preset",
      title: `Controles: Perfil ${deviceType === "gamepad" ? "Joystick" : "Teclado"} para ${gameTitle}`,
      data: {
        gameTitle,
        description:
          deviceType === "gamepad"
            ? "Mapeamento padrão Xbox/Switch com Deadzone ajustado e vibração habilitada."
            : "Layout padrão WASD, Espaço (pulo), Shift (correr) e mouse-look calibrado.",
        actionName: "apply_controls",
        actionPayload: { gameTitle, deviceType },
      },
    };
  }

  public static async prepareSwitchPort(
    gameTitle: string,
    targetPlatform: "macApp" | "ios" | "android"
  ): Promise<CerberusActionCard> {
    const platformLabel =
      targetPlatform === "macApp"
        ? "macOS Apple Silicon (.app)"
        : targetPlatform === "ios"
          ? "iOS / iPadOS (NX Hub)"
          : "Android ARM64 (.apk)";

    return {
      type: "game-action",
      title: `Portar Switch: ${gameTitle} → ${platformLabel}`,
      data: {
        gameTitle,
        description: `Compilação nativa via nxnative/nx2android direcionada para ${platformLabel}.`,
        actionName: "start_switch_port",
        actionPayload: { gameTitle, targetPlatform },
      },
    };
  }

  public static async requestGameUninstall(gameTitle: string): Promise<CerberusActionCard> {
    return {
      type: "game-action",
      title: `Desinstalar: ${gameTitle}`,
      data: {
        gameTitle,
        description: "Remover arquivos instalados e liberar espaço no disco.",
        actionName: "uninstall_game",
        actionPayload: { gameTitle },
      },
    };
  }

  public static async searchYouTube(gameTitle: string, query: string): Promise<CerberusActionCard[]> {
    const videos = await YouTubeSearchHelper.searchWalkthrough(gameTitle, query);
    return videos.map((v) => ({
      type: "youtube",
      title: v.title,
      data: {
        youtubeId: v.id,
        youtubeUrl: v.url,
        thumbnailUrl: v.thumbnailUrl,
        description: "Vídeo do YouTube (abrir em PiP)",
      },
    }));
  }
}
