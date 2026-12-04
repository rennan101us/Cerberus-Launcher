import fs from "node:fs/promises";
import path from "node:path";
import { app, type Session } from "electron";
import { ElectronBlocker } from "@ghostery/adblocker-electron";
import { logger } from "@main/services/logger";

export const CERBERUS_BROWSER_PARTITION = "persist:cerberus-browser";

class AdBlockServiceImpl {
  private blocker: ElectronBlocker | null = null;
  private initPromise: Promise<void> | null = null;
  private enabledSession: Session | null = null;
  private readonly blockedCounts = new Map<number, number>();
  private readonly disabledDomains = new Set<string>();
  private onCountChange?: (webContentsId: number, count: number) => void;

  public setCountListener(
    listener: (webContentsId: number, count: number) => void
  ) {
    this.onCountChange = listener;
  }

  public async attachToSession(targetSession: Session): Promise<void> {
    if (this.enabledSession === targetSession && this.blocker) return;

    if (!this.initPromise) {
      this.initPromise = this.initializeBlocker();
    }

    await this.initPromise;
    if (!this.blocker) return;

    if (this.enabledSession !== targetSession) {
      this.blocker.enableBlockingInSession(targetSession);
      this.enabledSession = targetSession;

      this.blocker.on("request-blocked", (request) => {
        const wcId = request.tabId;
        if (typeof wcId === "number" && wcId >= 0) {
          const next = (this.blockedCounts.get(wcId) ?? 0) + 1;
          this.blockedCounts.set(wcId, next);
          this.onCountChange?.(wcId, next);
        }
      });
    }
  }

  private async initializeBlocker(): Promise<void> {
    const cachePath = path.join(
      app.getPath("userData"),
      "cerberus-adblock-engine.bin"
    );

    try {
      this.blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
        path: cachePath,
        read: fs.readFile,
        write: fs.writeFile,
      });
      logger.info("[AdBlockService] Ghostery AdBlocker initialized");
    } catch (error) {
      logger.warn(
        "[AdBlockService] Failed to fetch adblock lists, attempting offline cache",
        error
      );
      try {
        const cached = await fs.readFile(cachePath);
        this.blocker = ElectronBlocker.deserialize(cached);
        logger.info("[AdBlockService] Loaded AdBlocker from local cache");
      } catch {
        this.blocker = ElectronBlocker.empty();
      }
    }
  }

  public getBlockedCount(webContentsId: number): number {
    return this.blockedCounts.get(webContentsId) ?? 0;
  }

  public resetBlockedCount(webContentsId: number): void {
    this.blockedCounts.set(webContentsId, 0);
    this.onCountChange?.(webContentsId, 0);
  }

  public clearTab(webContentsId: number): void {
    this.blockedCounts.delete(webContentsId);
  }

  public isDomainDisabled(domain: string): boolean {
    return this.disabledDomains.has(domain.toLowerCase());
  }

  public toggleDomain(domain: string): boolean {
    const normalized = domain.trim().toLowerCase();
    if (!normalized) return true;

    if (this.disabledDomains.has(normalized)) {
      this.disabledDomains.delete(normalized);
      if (this.blocker) {
        this.blocker.updateFromDiff({
          removed: [`@@||${normalized}^$document`],
        });
      }
      return true; // enabled
    }

    this.disabledDomains.add(normalized);
    if (this.blocker) {
      this.blocker.updateFromDiff({
        added: [`@@||${normalized}^$document`],
      });
    }
    return false; // disabled for this domain
  }
}

export const AdBlockService = new AdBlockServiceImpl();
