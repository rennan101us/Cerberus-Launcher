import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { app, BrowserWindow, shell, type Rectangle } from "electron";
import { registerEvent } from "../register-event";
import { parseExternalUrl } from "@main/helpers/external-url";
import { BrowserTabManager } from "@main/services/browser/browser-tab-manager";
import { WebDownloadManager } from "@main/services/browser/web-download-manager";
import { WindowManager } from "@main/services/window-manager";

registerEvent("browser:isMainWindowFocused", async () =>
  WindowManager.isMainWindowFocused()
);

const completedSplashes = new WeakSet<BrowserWindow>();
registerEvent("browser:finishSplash", async (event) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (
    !window ||
    window.webContents !== event.sender ||
    window.isMinimized() ||
    completedSplashes.has(window)
  ) return;
  completedSplashes.add(window);

  const focus = () => {
    if (window.isDestroyed() || window.isMinimized()) return;
    window.show();
    window.moveTop();
    window.focus();
  };

  if (process.platform !== "darwin") {
    focus();
    return;
  }

  if (app.isHidden()) app.show();
  app.focus({ steal: true });
  focus();

  setTimeout(() => {
    if (window.isDestroyed() || window.isMinimized() || window.isFocused()) return;
    const bundle = resolve(process.resourcesPath, "../..");
    if (app.isPackaged && bundle.endsWith(".app")) {
      // Launch Services activates the existing process even when AppKit declines app.focus.
      execFile("/usr/bin/open", ["-a", bundle], () => focus());
    } else {
      app.focus({ steal: true });
      focus();
    }
  }, 250);
});

registerEvent("browser:focusHostWindow", async () => {
  BrowserTabManager.focusHostWindow();
});

registerEvent("browser:getState", async () => BrowserTabManager.getState());

registerEvent("browser:openTab", async (_event, src: string) => {
  const url = parseExternalUrl(src);
  if (!url) return null;
  return BrowserTabManager.openTab(url);
});

registerEvent("browser:closeTab", async (_event, tabId: string) => {
  BrowserTabManager.closeTab(tabId);
});

registerEvent("browser:activateTab", async (_event, tabId: string | null, focusPage?: boolean) => {
  BrowserTabManager.activateTab(tabId, focusPage === true);
});

registerEvent(
  "browser:navigate",
  async (
    _event,
    tabId: string,
    action: "back" | "forward" | "reload" | "stop" | "url",
    url?: string
  ) => {
    BrowserTabManager.navigate(tabId, action, url);
  }
);

registerEvent("browser:setBounds", async (_event, bounds: Rectangle) => {
  BrowserTabManager.setBounds(bounds);
});

registerEvent("browser:setOverlayHidden", async (_event, hidden: boolean) => {
  BrowserTabManager.setOverlayHidden(hidden);
});

registerEvent(
  "browser:sendInputEvent",
  async (
    _event,
    payload:
      | { type: "mouseMove"; x: number; y: number }
      | {
          type: "mouseDown";
          x: number;
          y: number;
          button?: "left" | "right" | "middle";
          clickCount?: number;
        }
      | {
          type: "mouseUp";
          x: number;
          y: number;
          button?: "left" | "right" | "middle";
          clickCount?: number;
        }
      | {
          type: "mouseClick";
          x: number;
          y: number;
          button?: "left" | "right" | "middle";
          clickCount?: number;
        }
      | {
          type: "mouseWheel";
          x: number;
          y: number;
          deltaX: number;
          deltaY: number;
        }
      | { type: "keyDown"; keyCode: string; modifiers?: string[] }
      | { type: "zoom"; delta: number }
      | { type: "insertText"; text: string }
      | { type: "hideCursor" }
      | { type: "directionalMove"; direction: "up" | "down" | "left" | "right" }
      | { type: "directionalActivate" }
      | { type: "clearDirectionalFocus" }
  ) => {
    BrowserTabManager.sendInputEvent(payload);
  }
);

registerEvent(
  "browser:respondPermission",
  async (_event, requestId: string, granted: boolean) => {
    BrowserTabManager.respondPermission(requestId, granted);
  }
);

registerEvent(
  "browser:respondDialog",
  async (_event, requestId: string, confirmed: boolean, value?: string) => {
    BrowserTabManager.respondDialog(requestId, confirmed, value);
  }
);

registerEvent(
  "browser:executeContextMenuAction",
  async (
    _event,
    action: "open-tab" | "copy-link" | "copy-text" | "paste" | "back" | "reload",
    payload?: { linkUrl?: string; selectionText?: string }
  ) => {
    BrowserTabManager.executeContextMenuAction(action, payload);
  }
);

registerEvent("browser:toggleAdblock", async (_event, tabId: string) => {
  BrowserTabManager.toggleAdblock(tabId);
});

registerEvent("browser:openInSystemBrowser", async (_event, src: string) => {
  const url = parseExternalUrl(src);
  if (url) {
    await shell.openExternal(url);
  }
});

registerEvent("webDownloads:list", async () => WebDownloadManager.list());
registerEvent("webDownloads:pause", async (_event, id: string) =>
  WebDownloadManager.pause(id)
);
registerEvent("webDownloads:resume", async (_event, id: string) =>
  WebDownloadManager.resume(id)
);
registerEvent("webDownloads:cancel", async (_event, id: string) =>
  WebDownloadManager.cancel(id)
);
registerEvent("webDownloads:remove", async (_event, id: string) =>
  WebDownloadManager.remove(id)
);
registerEvent("webDownloads:openFile", async (_event, id: string) =>
  WebDownloadManager.openFile(id)
);
registerEvent("webDownloads:showInFolder", async (_event, id: string) =>
  WebDownloadManager.showInFolder(id)
);
