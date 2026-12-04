import type {
  BrowserWindow as BrowserWindowType,
  WebContentsView as WebContentsViewType,
} from "electron";

export type PipPlayerMode = "embed" | "direct";

export const PIP_HEADER_HEIGHT = 30;
export const PIP_PARTITION = "persist:cerberus-pip";

export class PipWindowServiceLayer1 {
  protected static pipWindow: BrowserWindowType | null = null;
  protected static pipView: WebContentsViewType | null = null;
  protected static currentTitle: string = "Cerberus PiP Walkthrough";
  protected static currentVideoId: string = "";
  protected static currentMode: PipPlayerMode = "direct";

  public static getDefaultMode(): PipPlayerMode {
    return "direct";
  }

  public static buildEmbedUrl(youtubeId: string): string {
    const cleanId = encodeURIComponent(youtubeId.trim());
    return `https://www.youtube-nocookie.com/embed/${cleanId}?autoplay=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&enablejsapi=1`;
  }

  public static buildDirectWatchUrl(youtubeId: string, startSec = 0): string {
    const cleanId = encodeURIComponent(youtubeId.trim());
    const time = Number.isFinite(startSec) ? Math.floor(startSec) : 0;
    return `https://www.youtube.com/watch?v=${cleanId}&autoplay=1${time > 0 ? `&t=${time}s` : ""}`;
  }

  public static buildPipShellHtml(title: string): string {
    const safeTitle = title
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #09090d;
      color: #f0f6fc;
    }
    .pip-header {
      width: 100%;
      height: ${PIP_HEADER_HEIGHT}px;
      background: linear-gradient(90deg, rgba(16, 16, 22, 0.99), rgba(28, 12, 16, 0.99));
      border-bottom: 1px solid rgba(220, 38, 38, 0.45);
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 8px;
      -webkit-app-region: drag;
    }
    .pip-drag-area {
      display: flex;
      align-items: center;
      gap: 6px;
      flex: 1;
      height: 100%;
      min-width: 24px;
    }
    .pip-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #dc2626;
      box-shadow: 0 0 6px #dc2626;
      flex-shrink: 0;
    }
    .pip-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      -webkit-app-region: no-drag;
    }
    .pip-btn {
      width: 22px;
      height: 22px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: rgba(255, 255, 255, 0.06);
      border: 1px solid rgba(255, 255, 255, 0.14);
      color: #e6edf3;
      border-radius: 5px;
      cursor: pointer;
      padding: 0;
      -webkit-app-region: no-drag;
      transition: background 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
    }
    .pip-btn svg {
      width: 13px;
      height: 13px;
      stroke: currentColor;
      fill: none;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
      pointer-events: none;
    }
    .pip-btn:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.16);
      border-color: rgba(255, 255, 255, 0.32);
      color: #fff;
    }
    .pip-btn:disabled {
      opacity: 0.32;
      cursor: default;
    }
    .pip-btn.is-active {
      background: rgba(220, 38, 38, 0.24);
      border-color: rgba(220, 38, 38, 0.58);
      color: #fecaca;
    }
    .pip-btn.pip-close {
      background: rgba(220, 38, 38, 0.22);
      border-color: rgba(220, 38, 38, 0.55);
      color: #fff;
    }
    .pip-btn.pip-close:hover {
      background: rgba(220, 38, 38, 0.55);
      border-color: rgba(248, 113, 113, 0.9);
    }
  </style>
</head>
<body>
  <div class="pip-header" title="Arraste para mover a janela PiP">
    <div class="pip-drag-area">
      <span class="pip-dot" aria-hidden="true"></span>
    </div>
    <div class="pip-actions">
      <button id="btn-back" class="pip-btn" type="button" title="Voltar" aria-label="Voltar" disabled>
        <svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>
      </button>
      <button id="btn-forward" class="pip-btn" type="button" title="Avançar" aria-label="Avançar" disabled>
        <svg viewBox="0 0 24 24"><path d="M9 18l6-6-6-6"/></svg>
      </button>
      <button id="btn-reload" class="pip-btn" type="button" title="Recarregar" aria-label="Recarregar">
        <svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>
      </button>
      <button id="btn-mode" class="pip-btn" type="button" title="Alternar modo (Embed / Direto)" aria-label="Alternar modo">
        <svg viewBox="0 0 24 24"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
      </button>
      <button id="btn-lyrics" class="pip-btn" type="button" title="Abrir em Tela Cheia com Letras" aria-label="Abrir em Tela Cheia com Letras">
        <svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="13" y2="13"/></svg>
      </button>
      <button id="btn-external" class="pip-btn" type="button" title="Abrir no navegador" aria-label="Abrir no navegador">
        <svg viewBox="0 0 24 24"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
      </button>
      <button id="btn-close" class="pip-btn pip-close" type="button" title="Fechar PiP" aria-label="Fechar PiP">
        <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
  </div>
  <script>
    const sendAction = (action) => {
      console.debug("__PIP_ACTION__:" + action);
      try {
        window.location.hash = "#pip-action:" + action + ":" + Date.now();
      } catch {}
    };
    document.getElementById("btn-back").addEventListener("click", () => sendAction("back"));
    document.getElementById("btn-forward").addEventListener("click", () => sendAction("forward"));
    document.getElementById("btn-reload").addEventListener("click", () => sendAction("reload"));
    document.getElementById("btn-mode").addEventListener("click", () => sendAction("toggle-mode"));
    document.getElementById("btn-lyrics").addEventListener("click", () => sendAction("open-lyrics"));
    document.getElementById("btn-external").addEventListener("click", () => sendAction("open-external"));
    document.getElementById("btn-close").addEventListener("click", () => sendAction("close"));

    window.__updatePipState = (state) => {
      const backBtn = document.getElementById("btn-back");
      const forwardBtn = document.getElementById("btn-forward");
      const modeBtn = document.getElementById("btn-mode");
      if (backBtn) backBtn.disabled = !state.canGoBack;
      if (forwardBtn) forwardBtn.disabled = !state.canGoForward;
      if (modeBtn) {
        modeBtn.classList.toggle("is-active", state.mode === "direct");
        modeBtn.title = state.mode === "direct"
          ? "Modo Direto ativo (clique para Embed)"
          : "Modo Embed ativo (clique para Direto)";
      }
    };
  </script>
</body>
</html>`;
  }

  protected static loadPipContent(
    view: WebContentsViewType,
    youtubeId: string,
    title: string,
    mode: PipPlayerMode = "direct",
    startSec?: number
  ): void {
    this.currentTitle = title;
    this.currentVideoId = youtubeId;
    this.currentMode = mode;
    const targetUrl =
      mode === "embed"
        ? this.buildEmbedUrl(youtubeId)
        : this.buildDirectWatchUrl(youtubeId, startSec);
    void view.webContents.loadURL(targetUrl, {
      httpReferrer: "https://www.youtube.com/",
    });
  }
}
