import crypto from "node:crypto";
import { WebContentsView, shell, type WebContents } from "electron";
import { logger } from "@main/services/logger";
import { AdBlockService, CERBERUS_BROWSER_PARTITION } from "../adblock-service";
import { BrowserTabManagerImplLayer1 } from "./browser-tab-manager-layer-1";
import { BROWSER_WEB_PRELOAD_PATH, getCleanChromiumUserAgent, isAuthOrCheckoutPopup, MAX_BROWSER_TABS, extractDomain } from "./browser-tab-manager-shared";
import type { BrowserTabInfo, InternalTab } from "./browser-tab-manager-shared";

export class BrowserTabManagerImplLayer2 extends BrowserTabManagerImplLayer1 {
  public async openTab(
    url: string,
    options?: {
      partition?: string;
      onClose?: () => void;
      cloudGame?: {
        xboxRegion?: string;
        isGeForce: boolean;
        onCreated: (contents: WebContents, tabId: string) => void;
      };
    }
  ): Promise<string | null> {
    if (!this.mainWindow || this.mainWindow.isDestroyed()) {
      if (!options?.cloudGame) await shell.openExternal(url);
      return null;
    }

    await this.ensureSessionReady();

    // Reuse oldest tab if limit reached
    if (this.tabs.size >= MAX_BROWSER_TABS) {
      const oldestId = this.tabs.keys().next().value;
      if (oldestId) this.closeTab(oldestId);
    }

async function resolvePartitionForUrl(url: string): Promise<string> {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (host.includes("luna.amazon.")) {
      return "persist:amazon_luna";
    }
    if (host.includes("xbox.com")) {
      try {
        const { XboxCloudStoreService } = await import(
          "@main/services/stores/xbox-cloud-store-service"
        );
        const primary = XboxCloudStoreService.getAccount() as {
          partition?: string;
        };
        if (primary?.partition) return primary.partition;
      } catch {
        // fallback to default xbox partition
      }
      return "persist:xbox_cloud";
    }
    if (host.includes("epicgames.com")) {
      return "persist:epic_store";
    }
    if (host.includes("geforcenow.com") || host.includes("nvidia.com")) {
      return "persist:geforce_now";
    }
  } catch {
    // Fallback to default browser partition
  }
  return CERBERUS_BROWSER_PARTITION;
}

    const id = crypto.randomUUID();
    const tabPartition = options?.partition ?? (await resolvePartitionForUrl(url));
    if (options?.cloudGame?.xboxRegion) {
      this.xboxRegions.set(tabPartition, options.cloudGame.xboxRegion);
    }
    await this.ensureSessionReady(tabPartition, options?.cloudGame?.isGeForce);
    if (!this.mainWindow || this.mainWindow.isDestroyed()) return null;
    const view = new WebContentsView({
      webPreferences: {
        partition: tabPartition,
        preload: BROWSER_WEB_PRELOAD_PATH,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    const domain = extractDomain(url);
    const info: BrowserTabInfo = {
      id,
      url,
      title: domain || url,
      favicon: null,
      isLoading: true,
      canGoBack: false,
      canGoForward: false,
      blockedCount: 0,
      isCloudGame: Boolean(options?.cloudGame),
      adblockEnabled: !AdBlockService.isDomainDisabled(domain),
    };

    const internal: InternalTab = { id, view, info, onClose: options?.onClose };
    this.tabs.set(id, internal);

    const wc = view.webContents;
    wc.setUserAgent(getCleanChromiumUserAgent());

    wc.setWindowOpenHandler(({ url: targetUrl }) => {
      if (/^https?:\/\//i.test(targetUrl)) {
        const isGeForceLogin = /^https:\/\/(accounts\.google\.com|login\.nvidia\.com|login\.live\.com|login\.microsoftonline\.com|appleid\.apple\.com)([/:?#]|$)/i.test(targetUrl);
        if (options?.cloudGame?.isGeForce ? isGeForceLogin : isAuthOrCheckoutPopup(targetUrl)) {
          return {
            action: "allow",
            overrideBrowserWindowOptions: {
              width: 960,
              height: 760,
              autoHideMenuBar: true,
              webPreferences: {
                partition: tabPartition,
                preload: BROWSER_WEB_PRELOAD_PATH,
                contextIsolation: true,
                nodeIntegration: false,
                sandbox: true,
              },
            },
          };
        }
        if (options?.cloudGame?.isGeForce) {
          void wc.loadURL(targetUrl).catch(() => undefined);
        } else {
          void this.openTab(targetUrl, { partition: tabPartition });
        }
      } else if (/^(magnet:|steam:)/i.test(targetUrl)) {
        void shell.openExternal(targetUrl);
      }
      return { action: "deny" };
    });

    wc.on("will-navigate", (event, targetUrl) => {
      if (/^(magnet:|steam:)/i.test(targetUrl)) {
        event.preventDefault();
        void shell.openExternal(targetUrl);
      }
    });

    const syncNavigation = () => {
      if (wc.isDestroyed()) return;
      const currentUrl = wc.getURL() || info.url;
      const currentDomain = extractDomain(currentUrl);
      info.url = currentUrl;
      info.canGoBack = wc.navigationHistory.canGoBack();
      info.canGoForward = wc.navigationHistory.canGoForward();
      info.adblockEnabled = !AdBlockService.isDomainDisabled(currentDomain);
      this.emitState();
    };

    wc.on("did-start-loading", () => {
      info.isLoading = true;
      this.emitState();
    });

    wc.on("did-stop-loading", () => {
      info.isLoading = false;
      syncNavigation();
    });

    wc.on("did-navigate", () => {
      AdBlockService.resetBlockedCount(wc.id);
      info.blockedCount = 0;
      void wc.session.cookies.flushStore().catch(() => {});
      syncNavigation();
    });

    wc.on("did-navigate-in-page", syncNavigation);

    wc.on("page-title-updated", (_ev, title) => {
      if (title) {
        info.title = title;
        this.emitState();
      }
    });

    wc.on("page-favicon-updated", (_ev, favicons) => {
      if (favicons.length > 0) {
        info.favicon = favicons[0];
        this.emitState();
      }
    });

    wc.on("context-menu", (_ev, params) => {
      if (!this.mainWindow || this.mainWindow.isDestroyed()) return;
      this.mainWindow.webContents.send("on-browser-context-menu", {
        x: params.x,
        y: params.y,
        linkUrl: params.linkURL || undefined,
        selectionText: params.selectionText || undefined,
        isEditable: params.isEditable,
      });
    });

    this.mainWindow.contentView.addChildView(view);
    this.activateTab(id);
    options?.cloudGame?.onCreated(wc, id);
    void wc.loadURL(url).catch((err) => {
      logger.warn("[BrowserTabManager] Failed to load URL", { url, err });
    });

    return id;
  }

  public focusHostWindow(): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.focus();
    }
  }

  public respondPermission(requestId: string, granted: boolean): void {
    this.browserPermissions.respond(requestId, granted);
  }

  public respondDialog(
    requestId: string,
    confirmed: boolean,
    value?: string
  ): void {
    const cb = this.pendingDialogs.get(requestId);
    if (!cb) return;
    this.pendingDialogs.delete(requestId);
    try {
      cb({ confirmed, value });
    } catch {
      // ignore
    }
  }
}
