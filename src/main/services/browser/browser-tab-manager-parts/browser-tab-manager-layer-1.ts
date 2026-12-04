import { BrowserWindow, session, type Rectangle } from "electron";
import { AdBlockService, CERBERUS_BROWSER_PARTITION } from "../adblock-service";
import { WebDownloadManager } from "../web-download-manager";
import { getCleanChromiumUserAgent, getCleanSecChUa } from "./browser-tab-manager-shared";
import { BrowserPermissions } from "./browser-permissions";
import { tabAfterClose } from "./tab-after-close";
import type { BrowserTabsState, InternalTab } from "./browser-tab-manager-shared";

export class BrowserTabManagerImplLayer1 {
  protected mainWindow: BrowserWindow | null = null;

  protected closedListener: (() => void) | null = null;

  protected readonly tabs = new Map<string, InternalTab>();

  protected activeTabId: string | null = null;

  protected currentBounds: Rectangle = { x: 0, y: 80, width: 1000, height: 600 };

  protected overlayHidden = false;

  protected clickFocusRequest = 0;

  protected readonly browserPermissions = new BrowserPermissions();

  protected readonly pendingDialogs = new Map<
    string,
    (res: { confirmed: boolean; value?: string }) => void
  >();

  protected readonly xboxRegions = new Map<string, string>();

  protected initializedPartitions = new Set<string>();

  protected cursorCssKeyByWcId = new Map<number, string>();

  protected mouseMoveInFlight = false;

  protected lastMouseMoveJsAt = 0;

  public getState(): BrowserTabsState {
    return {
      tabs: Array.from(this.tabs.values()).map((t) => ({ ...t.info })),
      activeTabId: this.activeTabId,
    };
  }

  protected emitState(): void {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(
        "on-browser-tabs-updated",
        this.getState()
      );
    }
  }

  protected refreshViewVisibility(): void {
    for (const [id, tab] of this.tabs.entries()) {
      const shouldShow =
        !this.overlayHidden &&
        this.activeTabId === id &&
        this.currentBounds.width > 0 &&
        this.currentBounds.height > 0;

      tab.view.setVisible(shouldShow);
      if (shouldShow) {
        tab.view.setBounds(this.currentBounds);
      }
    }
  }

  public closeTab(tabId: string): void {
    const tab = this.tabs.get(tabId);
    if (!tab) return;

    const wcId = tab.view.webContents.id;
    AdBlockService.clearTab(wcId);

    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      try {
        this.mainWindow.contentView.removeChildView(tab.view);
      } catch {
        // ignore if already removed
      }
    }

    if (!tab.view.webContents.isDestroyed()) {
      tab.view.webContents.setAudioMuted(true);
      tab.view.webContents.stop();
      tab.view.webContents.close();
    }

    this.tabs.delete(tabId);
    try {
      tab.onClose?.();
    } catch {
      // ignore tab onClose errors
    }

    const nextTabId = tabAfterClose(
      this.activeTabId,
      tab.info,
      Array.from(this.tabs.values(), (remainingTab) => remainingTab.info)
    );
    if (nextTabId !== this.activeTabId) {
      this.activateTab(nextTabId);
      return;
    }

    this.refreshViewVisibility();
    this.emitState();
  }

  public destroyAll(): void {
    for (const tabId of Array.from(this.tabs.keys())) {
      this.closeTab(tabId);
    }
  }

  public attachWindow(window: BrowserWindow): void {
    const previousWindow = this.mainWindow;
    if (previousWindow && !previousWindow.isDestroyed() && this.closedListener) {
      previousWindow.removeListener("closed", this.closedListener);
    }

    // Migrate any open tabs to the newly attached window (e.g. Classic <-> Big Picture)
    if (previousWindow && previousWindow !== window) {
      for (const tab of this.tabs.values()) {
        if (!previousWindow.isDestroyed()) {
          try {
            previousWindow.contentView.removeChildView(tab.view);
          } catch {
            // ignore if already detached
          }
        }
        if (!window.isDestroyed() && !tab.view.webContents.isDestroyed()) {
          try {
            window.contentView.addChildView(tab.view);
          } catch {
            // ignore if already attached
          }
        }
      }
    }

    this.mainWindow = window;
    this.overlayHidden = false;

    AdBlockService.setCountListener((webContentsId, count) => {
      for (const tab of this.tabs.values()) {
        if (tab.view.webContents.id === webContentsId) {
          tab.info.blockedCount = count;
          this.emitState();
          break;
        }
      }
    });

    WebDownloadManager.setListeners({
      onUpdate: (entries) => {
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send("on-web-downloads-updated", entries);
        }
      },
      onNewDownload: (entry) => {
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send("on-web-download-started", entry);
        }
      },
    });

    const onClosed = () => {
      if (this.mainWindow !== window) return;
      this.destroyAll();
      this.mainWindow = null;
      this.closedListener = null;
    };
    this.closedListener = onClosed;
    window.on("closed", onClosed);

    this.refreshViewVisibility();
    this.emitState();
  }

  protected async ensureSessionReady(
    partition: string = CERBERUS_BROWSER_PARTITION,
    useProviderHeaders = false
  ): Promise<void> {
    if (this.initializedPartitions.has(partition)) return;
    this.initializedPartitions.add(partition);
    const browserSession = session.fromPartition(partition);
    const cleanUa = getCleanChromiumUserAgent();
    const cleanSecChUa = getCleanSecChUa();
    if (!useProviderHeaders) try {
      browserSession.setUserAgent(cleanUa);
      browserSession.webRequest.onBeforeSendHeaders((details, callback) => {
        const headers = { ...details.requestHeaders };
        headers["User-Agent"] = cleanUa;
        if (headers["sec-ch-ua"] || headers["Sec-CH-UA"]) {
          headers["sec-ch-ua"] = cleanSecChUa;
          delete headers["Sec-CH-UA"];
        }
        const xboxRegion = this.xboxRegions.get(partition);
        if (xboxRegion && /(^|\.)(xbox\.com|xboxlive\.com)$/i.test(new URL(details.url).hostname)) {
          headers["X-Gssv-Preferred-Region"] = xboxRegion;
          headers["X-Gssv-Fallback-Region"] = "eastus";
        }
        callback({ requestHeaders: headers });
      });
    } catch {
      // ignore if another listener is already attached
    }
    if (partition === CERBERUS_BROWSER_PARTITION) {
      WebDownloadManager.attachToSession(browserSession);
      await AdBlockService.attachToSession(browserSession);
    }

    this.browserPermissions.attach(browserSession, () => {
      const tab = this.activeTabId ? this.tabs.get(this.activeTabId) : undefined;
      return { window: this.mainWindow, tab };
    });
  }

  public activateTab(tabId: string | null, focusPage = false): void {
    const previousTabId = this.activeTabId;
    this.clickFocusRequest++;
    this.activeTabId = tabId && this.tabs.has(tabId) ? tabId : null;
    if (this.activeTabId && this.activeTabId !== previousTabId && this.mainWindow && !this.mainWindow.isDestroyed()) {
      const activeTab = this.tabs.get(this.activeTabId);
      if (activeTab && !activeTab.view.webContents.isDestroyed()) {
        // Ensure the active WebContentsView is attached and raised on top of the current window
        try {
          this.mainWindow.contentView.addChildView(activeTab.view);
        } catch {
          // already attached
        }
      }
    }
    this.refreshViewVisibility();
    if (this.activeTabId) {
      const tab = this.tabs.get(this.activeTabId);
      if (tab && (tab.info.isCloudGame || focusPage) && !tab.view.webContents.isDestroyed() && !this.overlayHidden) {
        tab.view.webContents.focus();
      }
    } else if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.focus();
    }
    this.emitState();
  }
}
