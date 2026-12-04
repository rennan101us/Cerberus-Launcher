import { clipboard } from "electron";
import { BrowserTabManagerImplLayer2 } from "./browser-tab-manager-layer-2";

export class BrowserTabManagerImplLayer3 extends BrowserTabManagerImplLayer2 {
  public executeContextMenuAction(
    action: "open-tab" | "copy-link" | "copy-text" | "paste" | "back" | "reload",
    payload?: { linkUrl?: string; selectionText?: string }
  ): void {
    const tab = this.activeTabId ? this.tabs.get(this.activeTabId) : null;
    if (action === "open-tab" && payload?.linkUrl) {
      void this.openTab(payload.linkUrl);
      return;
    }
    if (action === "copy-link" && payload?.linkUrl) {
      clipboard.writeText(payload.linkUrl);
      return;
    }
    if (action === "copy-text" && payload?.selectionText) {
      clipboard.writeText(payload.selectionText);
      return;
    }
    if (!tab || tab.view.webContents.isDestroyed()) return;
    const wc = tab.view.webContents;
    if (action === "paste") {
      wc.focus();
      wc.paste();
    } else if (action === "back") {
      if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    } else if (action === "reload") {
      wc.reload();
    }
  }

  protected async notifyEditableFocusIfNeeded(
    tabId: string,
    wc: Electron.WebContents
  ): Promise<void> {
    if (!this.mainWindow || this.mainWindow.isDestroyed() || wc.isDestroyed()) {
      return;
    }
    const checkScript = `(() => {
      let el = document.activeElement;
      while (el?.shadowRoot?.activeElement) {
        el = el.shadowRoot.activeElement;
      }
      if (!el) return null;
      const isEditable =
        el.matches('textarea, input:not([type]), input[type="text"], input[type="search"], input[type="password"], input[type="email"], input[type="url"], input[type="tel"], input[type="number"]') ||
        el.isContentEditable;
      if (!isEditable) return null;
      return {
        tagName: el.tagName,
        value: typeof el.value === 'string' ? el.value : (el.textContent || ''),
      };
    })()`;

    try {
      const frames = wc.mainFrame?.framesInSubtree ?? [];
      for (const frame of frames) {
        if (frame.isDestroyed()) continue;
        try {
          const result = (await Promise.race([
            frame.executeJavaScript(checkScript, true),
            new Promise<null>((resolve) =>
              setTimeout(() => resolve(null), 250)
            ),
          ])) as {
            tagName?: string;
            value?: string;
          } | null;
          if (result && this.mainWindow && !this.mainWindow.isDestroyed()) {
            this.mainWindow.webContents.send("on-browser-editable-focus", {
              tabId,
              tagName: result.tagName,
              value: result.value ?? "",
            });
            return;
          }
        } catch {
          // cross-origin or detached frame
        }
      }
    } catch {
      // ignore
    }
  }
}
