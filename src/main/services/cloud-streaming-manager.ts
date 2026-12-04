import { Notification } from "electron";
import { MacOsAwdlGuard } from "./cloud-streaming/macos-awdl-guard";
import { updateGameRecord } from "./game-record-updater";
import { BrowserTabManager } from "./browser/browser-tab-manager";
import { logger } from "@main/services/logger";
import { levelKeys } from "@main/level";
import { PowerSaveBlockerManager } from "./power-save-blocker";
import { WindowManager } from "./window-manager";
import { AmazonLunaStoreService } from "./stores/amazon-luna-store-service";
import { buildGeForceNowLaunchUrl } from "./stores/geforce-now-store-service";
import {
  configureGeForceNowSession,
  GEFORCE_NOW_PARTITION,
  GEFORCE_NOW_USER_AGENT,
} from "./cloud-streaming/embedded-cloud-player-parts/embedded-cloud-player-shared";
import { CLOUD_SERVER_REGIONS, resolveAutomaticServerRegion } from "./cloud-streaming/cloud-stream-regions";
import { generateQueueDetectorScript, parseQueueConsoleMessage } from "./cloud-streaming/cloud-queue-detector";
import type { CloudQueueState, CloudStreamQualityProfile, CloudStreamServerRegion, Game } from "@types";
import { CloudStreamingManagerImplLayer1 } from "./cloud-streaming-manager-parts/cloud-streaming-manager-layer-1";
export * from "./cloud-streaming-manager-parts/cloud-streaming-manager-shared";

export class CloudStreamingManagerImpl extends CloudStreamingManagerImplLayer1 {
  private readonly openingGames = new Set<string>();

  public async launchGame(game: Game, requestedQuality?: CloudStreamQualityProfile): Promise<void> {
    const gameKey = levelKeys.game(game.shop, game.objectId);
    if (this.activeSessions.has(gameKey)) {
      this.focusStreamWindow(gameKey);
      return;
    }
    if (this.openingGames.has(gameKey)) return;

    this.openingGames.add(gameKey);
    try {
      await this.openGameTab(game, gameKey, requestedQuality ?? this.getQualityProfile());
    } finally {
      this.openingGames.delete(gameKey);
    }
  }

  private async openGameTab(game: Game, gameKey: string, quality: CloudStreamQualityProfile) {
    const isGeForce = game.shop === "geforce_now";
    const isXbox = game.shop === "xbox";
    const partition = isGeForce
      ? this.storage.getGeForceNow()?.partition || GEFORCE_NOW_PARTITION
      : isXbox
        ? this.storage.getXbox()?.partition || "persist:xbox_cloud"
        : this.storage.getLuna()?.partition || "persist:amazon_luna";
    const configuredRegion = this.getServerRegion();
    const { effectiveRegion, reason } =
      configuredRegion === "auto"
        ? resolveAutomaticServerRegion(game.title)
        : {
            effectiveRegion: configuredRegion as Exclude<CloudStreamServerRegion, "auto">,
            reason: `Região fixa selecionada manualmente: ${configuredRegion}`,
          };

    logger.info(`[CloudStreaming] Launching ${game.title} via ${game.shop}. Region: ${effectiveRegion} (${reason})`);

    const savedLunaUrl = game.launchOptions?.trim();
    const targetUrl =
      isGeForce
        ? buildGeForceNowLaunchUrl(game.objectId)
        : isXbox
          ? `https://www.xbox.com/play/launch/${game.objectId}?fRegion=${effectiveRegion}`
          : savedLunaUrl && /^https:\/\/luna\.amazon\.[a-z.]+\/game\//i.test(savedLunaUrl)
            ? savedLunaUrl
            : `https://luna.amazon.com/game/${game.objectId}`;

    const startedAt = performance.now();
    const initialQueueState: CloudQueueState = {
      active: true,
      gameKey,
      title: game.title,
      shop: game.shop,
      serverRegion: configuredRegion,
      serverRegionLabel: CLOUD_SERVER_REGIONS[configuredRegion]?.label || configuredRegion,
      rawStatusText: "Conectando ao servidor...",
      isReady: false,
      startedAt,
    };
    let releaseSessionResources: (() => void) | undefined;
    const tabId = await BrowserTabManager.openTab(targetUrl, {
      partition,
      cloudGame: {
        xboxRegion: isXbox ? effectiveRegion : undefined,
        isGeForce,
        onCreated: (contents, id) => {
          const customSession = contents.session;
          const host = WindowManager.mainWindow;
          const syncLuna = () => {
            if (game.shop === "luna") {
              void AmazonLunaStoreService.syncAuthFromSession(customSession, partition);
            }
          };
          const onBlur = () => {
            if (this.storage.getGeForceNowSettings().autoMuteOnBlur) {
              contents.setAudioMuted(true);
            }
          };
          const onFocus = () => {
            if (this.storage.getGeForceNowSettings().autoMuteOnBlur) {
              contents.setAudioMuted(false);
            }
          };
          const awdl = isGeForce && this.storage.getGeForceNowSettings().macosAwdlAntiLag
            ? MacOsAwdlGuard.acquire()
            : null;
          if (isGeForce) {
            configureGeForceNowSession(customSession, this.storage);
            contents.setUserAgent(GEFORCE_NOW_USER_AGENT);
            host?.on("blur", onBlur);
            host?.on("focus", onFocus);
            let lastInactivityNotification = 0;
            contents.on("page-title-updated", (_event, title) => {
              if (!/game ending in 60s|ending in 60|inactivity/i.test(title)) return;
              if (Date.now() - lastInactivityNotification < 30_000) return;
              lastInactivityNotification = Date.now();
              const settings = this.storage.getGeForceNowSettings();
              if (!settings.inactivityNotification) return;
              if (Notification.isSupported()) {
                new Notification({
                  title: "GeForce NOW — Aviso de Inatividade",
                  body: `Sua sessão em "${game.title}" será encerrada por inatividade.`,
                }).show();
              }
              if (settings.autoRefocusOnInactivity) this.focusStreamWindow(gameKey);
            });
          }
          releaseSessionResources = () => {
            host?.off("blur", onBlur);
            host?.off("focus", onFocus);
            syncLuna();
            void awdl?.then(async (acquired) => {
              if (acquired) await MacOsAwdlGuard.release();
            }).catch(() => undefined);
            void customSession.cookies.flushStore().catch(() => undefined);
          };
          contents.on("did-finish-load", () => {
            void contents.executeJavaScript(generateQueueDetectorScript()).catch(() => undefined);
            syncLuna();
          });
          contents.on("console-message", (_event, _level, message) => {
            const parsed = parseQueueConsoleMessage(message);
            if (!parsed) return;

            if (parsed.type === "stream-ready" || parsed.isReady) {
              initialQueueState.isReady = true;
              initialQueueState.rawStatusText = "Jogo pronto!";
            } else if (parsed.type === "queue-update") {
              initialQueueState.queuePosition = parsed.queuePosition;
              initialQueueState.estimatedWaitMinutes = parsed.estimatedWaitMinutes;
              initialQueueState.rawStatusText = parsed.rawStatusText || initialQueueState.rawStatusText;
            }
            WindowManager.sendToAppWindows("on-cloud-queue-update", initialQueueState);
          });

          this.activeSessions.set(gameKey, {
            gameKey, shop: game.shop, objectId: game.objectId, title: game.title,
            startedAt, quality, region: configuredRegion, tabId: id,
          });
          PowerSaveBlockerManager.markCompatibilityLaunchStarted(gameKey);
          WindowManager.sendToAppWindows("on-games-running");
          WindowManager.sendToAppWindows("on-cloud-queue-update", initialQueueState);
        },
      },
      onClose: () => {
        releaseSessionResources?.();
        void this.finishSession(game, gameKey, startedAt);
      },
    });
    if (!tabId) throw new Error("Cloud game requires an open Cerberus window");
  }

  private async finishSession(game: Game, gameKey: string, startedAt: number) {
    this.activeSessions.delete(gameKey);
    PowerSaveBlockerManager.markGameClosed(gameKey);
    WindowManager.sendToAppWindows("on-games-running");
    WindowManager.sendToAppWindows("on-cloud-queue-update", { active: false, gameKey });

    const elapsedMs = Math.round(performance.now() - startedAt);
    logger.info(`[CloudStreaming] Session ended for ${game.title}. Playtime: ${elapsedMs}ms`);

    try {
      const updated = await updateGameRecord(gameKey, (stored) => ({
        playTimeInMilliseconds: (stored.playTimeInMilliseconds ?? 0) + elapsedMs,
        lastTimePlayed: new Date(),
      }));
      if (updated) WindowManager.sendToAppWindows("on-library-updated");
    } catch (err) {
      logger.error("[CloudStreaming] Failed saving session playtime", err);
    }
  }
}

export const CloudStreamingManager = new CloudStreamingManagerImpl();
