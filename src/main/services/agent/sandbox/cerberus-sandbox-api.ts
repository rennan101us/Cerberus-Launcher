import type { CerberusActionCard } from "@types";
import { CerberusToolsEngine } from "../tools/cerberus-tools-engine.js";
import { CerberusLauncherActions } from "../tools/cerberus-launcher-actions.js";
import { CerberusSettingsActions } from "../tools/cerberus-settings-actions.js";
import {
  CerberusRepairAndPortActions,
  type CerberusPortTarget,
} from "../tools/cerberus-repair-and-port-actions.js";
import { CerberusAiBrowserService } from "../tools/cerberus-ai-browser.js";
import { CompanionSessionStore } from "../companion-session-store.js";
import { captureActiveGameScreen } from "../voice/screen-capture-helper.js";
import type { CerberusPolicyMode } from "../harness/policy-engine.js";
import { CerberusStorageActions, type RemovalMode } from "../tools/cerberus-storage-actions.js";
import { buildCerberusSandboxExtensions } from "./cerberus-sandbox-extensions.js";

export interface SandboxRunArtifacts {
  actionCards: CerberusActionCard[];
  autoOpenPipVideoId?: string;
  capturedImageBase64?: string;
}

export interface SandboxApiOptions {
  policyMode?: CerberusPolicyMode;
  mcpNamespace?: Record<string, Record<string, (args?: Record<string, unknown>) => Promise<unknown>>>;
  readGameLogs?: (gameTitle?: string, maxLines?: number) => Promise<{ ok: boolean; logSnippet: string }>;
  saveMemoryFact?: (fact: string, category?: "about_player" | "relationship" | "shared_gaming") => Promise<{ ok: boolean }>;
  searchMemory?: (query: string) => Promise<string[]>;
}

/**
 * Constrói o objeto `cerberus` injetado na sandbox do Local Code Mode,
 * coletando ActionCards e efeitos colaterais seguros (PiP, captura de tela).
 */
export function buildCerberusSandboxApi(options?: SandboxApiOptions): {
  api: Record<string, unknown>;
  artifacts: SandboxRunArtifacts;
} {
  const artifacts: SandboxRunArtifacts = { actionCards: [] };

  const api = {
    catalogue: Object.freeze({
      search: async (query: string) => {
        const res = await CerberusLauncherActions.searchAcrossAllCatalogueTabs(query);
        if (res.cards?.length) artifacts.actionCards.push(...res.cards);
        return { summary: res.summary, cards: res.cards };
      },
    }),

    library: Object.freeze({
      list: async () => {
        const inv = await CerberusToolsEngine.getLibraryInventory();
        return {
          summary: inv.summaryText,
          installed: inv.installedGames.map((g) => g.title),
          downloading: inv.downloadingGames.map((d) => `${d.title} (${d.progress}%)`),
        };
      },
      toggleFavorite: async (gameTitle: string, favorite?: boolean) => {
        const res = await CerberusLauncherActions.toggleFavoriteGame(
          gameTitle,
          favorite ?? true
        );
        return { ok: res.ok, message: res.message };
      },
      launch: async (gameTitle: string) =>
        CerberusLauncherActions.launchOrCloseInstalledGame(gameTitle, "launch"),
      close: async (gameTitle: string) =>
        CerberusLauncherActions.launchOrCloseInstalledGame(gameTitle, "close"),
      uninstall: async (
        gameTitle: string,
        optionsOrConfirmed?:
          | boolean
          | { mode?: RemovalMode; deleteSaves?: boolean; removeFromLibrary?: boolean; confirmed?: boolean }
      ) => {
        const opts =
          typeof optionsOrConfirmed === "boolean"
            ? { confirmed: optionsOrConfirmed }
            : optionsOrConfirmed;
        return CerberusStorageActions.uninstallGame(gameTitle, opts);
      },
    }),

    downloads: Object.freeze({
      findSources: async (gameTitle: string) => {
        const found = await CerberusLauncherActions.findDownloadSourcesForGame(gameTitle);
        const candidates = found?.candidates || [];
        return {
          count: candidates.length,
          sources: candidates.slice(0, 6).map((s, idx) => ({
            id: s.id || String(idx + 1),
            title: s.gameTitle || gameTitle,
            source: s.sourceName || "Cerberus.app",
            size: s.fileSize,
          })),
        };
      },
      start: async (sourceIdOrTitle: string) => {
        const found = await CerberusLauncherActions.findDownloadSourcesForGame(sourceIdOrTitle);
        const target = found?.candidates?.[0];
        if (!target) {
          return { ok: false, message: `Nenhuma fonte limpa encontrada para "${sourceIdOrTitle}".` };
        }
        const started = await CerberusLauncherActions.startDownloadFromSource(target);
        const ok = started.state !== "failed" && started.state !== "expired";
        const label = target.gameTitle || sourceIdOrTitle;
        return {
          ok,
          message: ok
            ? `Download de "${label}" iniciado (${started.state}).`
            : `Não foi possível iniciar o download de "${label}" (${started.state}).`,
        };
      },
    }),

    ports: Object.freeze({
      start: async (gameTitle: string, target: CerberusPortTarget) => {
        const res = await CerberusRepairAndPortActions.startMultiPlatformPort(gameTitle, target);
        if (res.card) artifacts.actionCards.push(res.card);
        return { ok: res.ok, message: res.message };
      },
    }),

    repair: Object.freeze({
      diagnoseAndFix: async (gameTitle: string) => {
        const report = await CerberusRepairAndPortActions.diagnoseAndRepairGame(gameTitle);
        if (report.card) artifacts.actionCards.push(report.card);
        return {
          ok: report.ok,
          checks: report.checks,
          actionsApplied: report.actionsApplied,
          message: report.message,
        };
      },
    }),

    diagnostics: Object.freeze({
      readGameLogs: async (gameTitle?: string, maxLines = 60) => {
        if (options?.readGameLogs) {
          return options.readGameLogs(gameTitle, maxLines);
        }
        return { ok: true, logSnippet: "Nenhum erro recente encontrado nos logs." };
      },
    }),

    guides: Object.freeze({
      youtubePiP: async (gameTitle: string, query: string, autoOpen = true) => {
        const cards = await CerberusToolsEngine.searchYouTube(gameTitle, query);
        if (cards.length) artifacts.actionCards.push(...cards);
        const videoId = cards[0]?.data?.youtubeId;
        if (autoOpen && videoId) artifacts.autoOpenPipVideoId = videoId;
        return { ok: cards.length > 0, videoId, cards };
      },
      walkthrough: async (gameTitle: string, query: string) => {
        const res = await CerberusToolsEngine.searchWalkthroughWithContext(gameTitle, query);
        if (res.cards?.length) artifacts.actionCards.push(...res.cards);
        return { text: res.guidesContext, cards: res.cards };
      },
    }),

    browser: Object.freeze({
      openInBigPicture: async (url: string, title?: string) => {
        try {
          const { BrowserTabManager } = await import(
            "@main/services/browser/browser-tab-manager"
          );
          if (typeof (BrowserTabManager as any)?.openTab === "function") {
            await (BrowserTabManager as any).openTab(url);
            return { ok: true, message: `Aba aberta no navegador interno do Big Picture: ${url}` };
          }
        } catch {}
        CerberusAiBrowserService.openInteractiveBrowser(url, title || "Cerberus Browser");
        return { ok: true, message: `Navegador aberto em ${url}` };
      },
      searchInBigPicture: async (query: string) => {
        const url = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
        try {
          const { BrowserTabManager } = await import(
            "@main/services/browser/browser-tab-manager"
          );
          if (typeof (BrowserTabManager as any)?.openTab === "function") {
            await (BrowserTabManager as any).openTab(url);
            return { ok: true, url, message: `Pesquisa aberta no navegador do Big Picture.` };
          }
        } catch {}
        CerberusAiBrowserService.openInteractiveBrowser(url, `Busca: ${query}`);
        return { ok: true, url, message: `Pesquisa aberta em ${url}` };
      },
      readPage: async (url: string) => {
        const page = (await CerberusAiBrowserService.readRenderedPage(url)) as any;
        const body = String(page?.content || page?.text || page?.excerpt || "");
        return { title: String(page?.title || ""), text: body.slice(0, 3500) };
      },
    }),

    settings: Object.freeze({
      getPreferences: async () => CerberusSettingsActions.getPreferences(),
      setHighlightTheme: async (themeOrHex: string, customHex?: string) =>
        CerberusSettingsActions.setHighlightTheme(themeOrHex, customHex),
      toggleSetting: async (key: string, value?: boolean) =>
        CerberusSettingsActions.toggleSetting(key, value),
    }),

    gaming: Object.freeze({
      getActiveGame: async () => ({
        title: CompanionSessionStore.getSnapshot().activeGameTitle ?? null,
      }),
      getAchievements: async (gameTitle?: string) => {
        try {
          const level = (await import("@main/level")) as any;
          const gamesSublevel = level.gamesSublevel;
          const achievementsSublevel =
            level.gameAchievementsSublevel || level.gamesAchievementsSublevel;
          const allGames = (await gamesSublevel.iterator().all()) as Array<[string, any]>;
          const targetTitle = (
            gameTitle ||
            CompanionSessionStore.getSnapshot().activeGameTitle ||
            ""
          ).toLowerCase();
          const found = allGames.find(
            ([, g]) =>
              !g?.isDeleted &&
              targetTitle &&
              typeof g?.title === "string" &&
              g.title.toLowerCase().includes(targetTitle)
          );
          if (!found || !achievementsSublevel) {
            return { summary: "Nenhuma conquista localizada para este jogo.", items: [] };
          }
          const [key, game] = found;
          const data = (await achievementsSublevel.get(key).catch(() => null)) as any;
          const unlocked = Array.isArray(data?.unlockedAchievements)
            ? data.unlockedAchievements
            : [];
          const all = Array.isArray(data?.achievements) ? data.achievements : [];
          const unlockedSet = new Set(unlocked.map((u: any) => u?.name));
          const items = all.slice(0, 40).map((a: any) => ({
            name: String(a?.displayName || a?.name || "Conquista"),
            unlocked: unlockedSet.has(a?.name),
          }));
          return {
            summary: `${game.title}: ${unlocked.length}/${all.length || unlocked.length} conquistas desbloqueadas.`,
            items,
          };
        } catch {
          return { summary: "Conquistas indisponíveis no momento.", items: [] };
        }
      },
      captureScreen: async (gameTitle?: string) => {
        const img = await captureActiveGameScreen(
          gameTitle || CompanionSessionStore.getSnapshot().activeGameTitle || undefined
        );
        if (img) artifacts.capturedImageBase64 = img;
        return { ok: Boolean(img), hasImage: Boolean(img) };
      },
      notify: async (
        title: string,
        description?: string,
        variant: "success" | "info" | "warning" | "error" = "info"
      ) => {
        try {
          const { SoundwaveWindowService } = await import(
            "../voice/soundwave-window-service.js"
          );
          SoundwaveWindowService.updateState({
            mode: "idle",
            announcement: {
              id: `cerb-notify-${Date.now()}`,
              title,
              description,
              variant,
              priority: 6,
            },
          });
        } catch {}
        return { ok: true };
      },
    }),

    memory: Object.freeze({
      saveFact: async (
        fact: string,
        category: "about_player" | "relationship" | "shared_gaming" = "about_player"
      ) => {
        if (options?.saveMemoryFact) return options.saveMemoryFact(fact, category);
        return { ok: true };
      },
      search: async (query: string) => {
        if (options?.searchMemory) return options.searchMemory(query);
        return [];
      },
    }),

    ...buildCerberusSandboxExtensions(options?.policyMode ?? "balanced"),

    mcp: Object.freeze(options?.mcpNamespace || {}),
  };

  return { api: Object.freeze(api), artifacts };
}
