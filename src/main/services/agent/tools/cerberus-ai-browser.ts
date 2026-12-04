import type { BrowserWindow as BrowserWindowType } from "electron";
import { CerberusYouTubeAdBlocker } from "../../pip/youtube-adblock.js";

export interface AiBrowserPageExtract {
  url: string;
  title: string;
  content: string;
}

/**
 * AI Browser nativo da Cerberus (inspirado no super-agent-party):
 * 1. Modo Headless Reader: carrega páginas web renderizadas via JS (Fextralife, Game8, AppleGamingWiki,
 *    CrossOver Compatibility Database, ProtonDB, IGN) em uma BrowserWindow oculta e extrai o texto tático limpo.
 * 2. Modo Visual Browser: abre uma janela de navegação enxuta e sem anúncios dentro do Cerberus.app.
 */
export class CerberusAiBrowserService {
  private static browserWindow: BrowserWindowType | null = null;

  public static async readRenderedPage(
    targetUrl: string,
    timeoutMs = 3200
  ): Promise<AiBrowserPageExtract | null> {
    if (!/^https?:\/\//i.test(targetUrl)) return null;

    let headlessWin: BrowserWindowType | null = null;
    try {
      const { BrowserWindow } = (await import("electron")) as any;
      if (!BrowserWindow) return null;
      const win: BrowserWindowType = new BrowserWindow({
        width: 1024,
        height: 768,
        show: false,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          offscreen: true,
        },
      });
      headlessWin = win;

      CerberusYouTubeAdBlocker.attachToSession(win.webContents.session);
      win.webContents.setAudioMuted(true);

      await Promise.race([
        win.loadURL(targetUrl),
        new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
      ]);

      const extracted = await win.webContents.executeJavaScript(`
        (() => {
          const removeSelectors = ["nav", "footer", "header", "script", "style", "noscript", "iframe", "aside", ".ads", ".ad-banner"];
          const clone = document.body ? document.body.cloneNode(true) : null;
          if (!clone) return { title: document.title || "", text: "" };
          for (const sel of removeSelectors) {
            clone.querySelectorAll(sel).forEach((el) => el.remove());
          }
          const mainEl = clone.querySelector("article, main, [role='main'], .wiki-content, #content") || clone;
          const text = (mainEl.innerText || "").replace(/\\s+/g, " ").trim().slice(0, 2600);
          return { title: document.title || "", text };
        })();
      `);

      return {
        url: targetUrl,
        title: extracted?.title || targetUrl,
        content: extracted?.text || "",
      };
    } catch {
      return null;
    } finally {
      if (headlessWin && !headlessWin.isDestroyed()) {
        headlessWin.destroy();
      }
    }
  }

  public static openInteractiveBrowser(
    targetUrl: string,
    title = "Cerberus AI Browser"
  ): void {
    if (!/^https?:\/\//i.test(targetUrl)) return;

    if (this.browserWindow && !this.browserWindow.isDestroyed()) {
      this.browserWindow.setTitle(title);
      void this.browserWindow.loadURL(targetUrl);
      this.browserWindow.show();
      this.browserWindow.focus();
      return;
    }

    void import("electron")
      .then((el: any) => {
        const BrowserWindow = el?.BrowserWindow;
        const screen = el?.screen;
        if (!BrowserWindow || !screen) return;

        const primaryDisplay = screen.getPrimaryDisplay();
        const { width, height } = primaryDisplay.workAreaSize;
        const winWidth = Math.min(1080, Math.round(width * 0.78));
        const winHeight = Math.min(760, Math.round(height * 0.82));

        const win = new BrowserWindow({
          width: winWidth,
          height: winHeight,
          minWidth: 520,
          minHeight: 400,
          title,
          backgroundColor: "#0c0c10",
          autoHideMenuBar: true,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
          },
          show: false,
        });

        this.browserWindow = win;
        CerberusYouTubeAdBlocker.attachToSession(win.webContents.session);
        CerberusYouTubeAdBlocker.attachToWebContents(win.webContents);

        void win.loadURL(targetUrl);

        win.once("ready-to-show", () => {
          if (!win.isDestroyed()) {
            win.show();
          }
        });

        win.on("closed", () => {
          this.browserWindow = null;
        });
      })
      .catch(() => {});
  }
}
