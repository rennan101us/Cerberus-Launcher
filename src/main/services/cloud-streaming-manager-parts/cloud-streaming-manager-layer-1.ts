import { BrowserTabManager } from "../browser/browser-tab-manager";
import { WindowManager } from "../window-manager";
import { StoreAccountStorage } from "../stores/store-account-storage";
import type { CloudStreamQualityProfile, CloudStreamServerRegion } from "@types";
import type { ActiveCloudStreamingSession } from "./cloud-streaming-manager-shared";

export class CloudStreamingManagerImplLayer1 {
  protected readonly storage = new StoreAccountStorage();

  protected readonly activeSessions = new Map<string, ActiveCloudStreamingSession>();

  public getQualityProfile(): CloudStreamQualityProfile {
    return this.storage.getCloudStreamQuality();
  }

  public getServerRegion(): CloudStreamServerRegion {
    return this.storage.getCloudStreamRegion();
  }

  public getActiveSessions(): ActiveCloudStreamingSession[] {
    return Array.from(this.activeSessions.values());
  }

  public isSessionActive(gameKey: string): boolean {
    return this.activeSessions.has(gameKey);
  }

  public setQualityProfile(quality: CloudStreamQualityProfile): void {
    this.storage.setCloudStreamQuality(quality);
  }

  public setServerRegion(region: CloudStreamServerRegion): void {
    this.storage.setCloudStreamRegion(region);
  }

  public focusStreamWindow(gameKey?: string): void {
    const active = gameKey
      ? this.activeSessions.get(gameKey)
      : this.activeSessions.values().next().value;
    const window = WindowManager.mainWindow;
    if (!active || !window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
    BrowserTabManager.activateTab(active.tabId);
  }

  public cancelStream(gameKey?: string): void {
    const active = gameKey
      ? this.activeSessions.get(gameKey)
      : this.activeSessions.values().next().value;
    if (active) BrowserTabManager.closeTab(active.tabId);
  }
}
