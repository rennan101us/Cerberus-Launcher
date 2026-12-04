import crypto from "node:crypto";
import path from "node:path";
import { app, type BrowserWindow, type Session } from "electron";
import { logger } from "@main/services/logger";
import type { InternalTab } from "./browser-tab-manager-shared";
import { LunaPermissionGrants, lunaPermissionKey } from "./luna-permissions";

export class BrowserPermissions {
  private lunaGrants?: LunaPermissionGrants;
  private readonly pendingLunaGrants = new Map<string, Array<(granted: boolean) => void>>();
  private readonly pendingPermissions = new Map<string, (granted: boolean) => void>();

  attach(
    browserSession: Session,
    getContext: () => { window: BrowserWindow | null; tab?: InternalTab }
  ): void {
    browserSession.setPermissionRequestHandler(
      (wc, permission, callback, details) => {
        const { window, tab } = getContext();
        if (!window || window.isDestroyed()) {
          callback(false);
          return;
        }
        const origin = details.requestingUrl || (details.isMainFrame ? wc.getURL() : "");
        const grantKey = lunaPermissionKey(
          Boolean(tab?.info.isCloudGame && tab.view.webContents === wc),
          wc.getURL(), origin, permission
        );
        if (grantKey && this.getLunaGrants().has(grantKey)) {
          callback(true);
          return;
        }
        const requestedPage = wc.getURL();
        const pendingKey = grantKey && `${wc.id}|${grantKey}|${requestedPage}`;
        const pending = pendingKey ? this.pendingLunaGrants.get(pendingKey) : undefined;
        if (pending) {
          pending.push(callback);
          return;
        }
        const callbacks = [callback];
        if (pendingKey) this.pendingLunaGrants.set(pendingKey, callbacks);

        const requestId = crypto.randomUUID();
        this.pendingPermissions.set(requestId, (granted) => {
          if (pendingKey) this.pendingLunaGrants.delete(pendingKey);
          const allowed = granted && !wc.isDestroyed() &&
            (!grantKey || wc.getURL() === requestedPage);
          if (allowed && grantKey) {
            try {
              this.getLunaGrants().remember(grantKey);
            } catch (error) {
              logger.warn("[BrowserTabManager] Could not save Luna permission", error);
            }
          }
          for (const respond of callbacks) respond(allowed);
        });
        window.webContents.send("on-browser-permission-request", {
          requestId,
          permission,
          origin: origin || "unknown",
        });
      }
    );
  }

  private getLunaGrants(): LunaPermissionGrants {
    return this.lunaGrants ??= new LunaPermissionGrants(
      path.join(app.getPath("userData"), "luna-browser-permissions.json")
    );
  }

  respond(requestId: string, granted: boolean): void {
    const respond = this.pendingPermissions.get(requestId);
    this.pendingPermissions.delete(requestId);
    respond?.(granted);
  }
}
