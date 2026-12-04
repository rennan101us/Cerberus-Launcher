import { type Rectangle } from "electron";
import { AdBlockService } from "./adblock-service";
import { BrowserTabManagerImplLayer4 } from "./browser-tab-manager-parts/browser-tab-manager-layer-4";
import { extractDomain } from "./browser-tab-manager-parts/browser-tab-manager-shared";
export * from "./browser-tab-manager-parts/browser-tab-manager-shared";

export class BrowserTabManagerImpl extends BrowserTabManagerImplLayer4 {
  public navigate(
    tabId: string,
    action: "back" | "forward" | "reload" | "stop" | "url",
    url?: string
  ): void {
    const tab = this.tabs.get(tabId);
    if (!tab || tab.view.webContents.isDestroyed()) return;
    const wc = tab.view.webContents;

    switch (action) {
      case "back":
        if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
        break;
      case "forward":
        if (wc.navigationHistory.canGoForward()) {
          wc.navigationHistory.goForward();
        }
        break;
      case "reload":
        wc.reload();
        break;
      case "stop":
        wc.stop();
        break;
      case "url":
        if (url) {
          const normalized = /^https?:\/\//i.test(url)
            ? url
            : `https://${url}`;
          void wc.loadURL(normalized);
        }
        break;
    }
  }

  public toggleAdblock(tabId: string): void {
    const tab = this.tabs.get(tabId);
    if (!tab) return;
    const domain = extractDomain(tab.info.url);
    if (!domain) return;
    tab.info.adblockEnabled = AdBlockService.toggleDomain(domain);
    if (!tab.view.webContents.isDestroyed()) {
      tab.view.webContents.reload();
    }
    this.emitState();
  }

  public setBounds(bounds: Rectangle): void {
    this.currentBounds = {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.max(0, Math.round(bounds.width)),
      height: Math.max(0, Math.round(bounds.height)),
    };
    this.refreshViewVisibility();
  }

  public setOverlayHidden(hidden: boolean): void {
    if (this.overlayHidden !== hidden) this.clickFocusRequest++;
    if (this.overlayHidden === hidden) return;
    this.overlayHidden = hidden;
    this.refreshViewVisibility();
  }
}

export const BrowserTabManager = new BrowserTabManagerImpl();
