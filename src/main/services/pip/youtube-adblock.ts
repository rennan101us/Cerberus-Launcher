import type { Session, WebContents } from "electron";

const YOUTUBE_AD_URL_PATTERNS = [
  "*://*.doubleclick.net/*",
  "*://*.googlesyndication.com/*",
  "*://*.googleadservices.com/*",
  "*://adservice.google.com/*",
  "*://*.youtube.com/api/stats/ads*",
  "*://*.youtube.com/pagead/*",
  "*://*.youtube.com/ptracking*",
  "*://*.youtube.com/get_midroll_*",
  "*://*.youtube-nocookie.com/api/stats/ads*",
  "*://*.youtube-nocookie.com/pagead/*",
  "*://*.youtube-nocookie.com/ptracking*",
  "*://*.youtube-nocookie.com/get_midroll_*",
];

const YOUTUBE_REFERER_PATTERNS = [
  "*://*.youtube.com/*",
  "*://*.youtube-nocookie.com/*",
  "*://*.googlevideo.com/*",
];

const CLEAN_CHROME_MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ADBLOCK_COSMETIC_CSS = `
  .ytp-ad-overlay-container,
  .ytp-ad-message-container,
  .ytp-ad-module,
  .ytp-ad-image-overlay,
  .ytp-ad-text-overlay,
  .video-ads,
  #player-ads,
  ytd-companion-slot-renderer,
  ytd-action-companion-ad-renderer,
  ytd-promoted-sparkles-web-renderer,
  ytd-display-ad-renderer,
  .ytp-ce-element,
  .ytp-cards-teaser,
  .ytp-pause-overlay {
    display: none !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }
`;

const ADBLOCK_AUTO_SKIP_SCRIPT = `
(() => {
  if (window.__cerberusAdBlockActive) return;
  window.__cerberusAdBlockActive = true;

  const skipAds = () => {
    try {
      const skipSelectors = [
        ".ytp-ad-skip-button",
        ".ytp-ad-skip-button-modern",
        ".ytp-skip-ad-button",
        ".ytp-ad-overlay-close-button"
      ];
      for (const sel of skipSelectors) {
        const btn = document.querySelector(sel);
        if (btn && typeof btn.click === "function") {
          btn.click();
        }
      }

      const player = document.querySelector("#movie_player, .html5-video-player");
      if (player && player.classList.contains("ad-showing")) {
        const video = player.querySelector("video");
        if (video) {
          video.muted = true;
          video.playbackRate = 16;
          if (Number.isFinite(video.duration) && video.duration > 0 && video.duration < 180) {
            video.currentTime = Math.max(0, video.duration - 0.1);
          }
        }
      }
    } catch {}
  };

  setInterval(skipAds, 60);
  const obs = new MutationObserver(skipAds);
  if (document.documentElement) {
    obs.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
  }
})();
`;

export class CerberusYouTubeAdBlocker {
  private static attachedSessions = new WeakSet<Session>();

  /**
   * Verifica se uma URL corresponde a um endpoint de propaganda ou telemetria de anúncios do YouTube
   */
  public static isAdRequestUrl(rawUrl: string): boolean {
    const lower = rawUrl.toLowerCase();
    return (
      lower.includes("doubleclick.net/") ||
      lower.includes("googlesyndication.com/") ||
      lower.includes("googleadservices.com/") ||
      lower.includes("adservice.google.com/") ||
      lower.includes("/api/stats/ads") ||
      lower.includes("/pagead/") ||
      lower.includes("/ptracking") ||
      lower.includes("/get_midroll_")
    );
  }

  /**
   * Ativa o bloqueador de anúncios em 3 camadas e a correção definitiva do Erro 153 (Referer + Origin)
   * em uma sessão do Electron. Impacto de memória: < 0.5 MB RAM.
   */
  public static attachToSession(targetSession?: Session): void {
    void (async () => {
      try {
        let sess = targetSession;
        if (!sess) {
          const electron = (await import("electron")) as any;
          sess = electron.session?.defaultSession;
        }
        if (!sess || this.attachedSessions.has(sess)) return;
        this.attachedSessions.add(sess);

        // Camada 1: Bloqueio de Rede de Manifestos e Telemetria de Propaganda
        sess.webRequest.onBeforeRequest(
          { urls: YOUTUBE_AD_URL_PATTERNS },
          (details, callback) => {
            if (this.isAdRequestUrl(details.url)) {
              callback({ cancel: true });
              return;
            }
            callback({ cancel: false });
          }
        );

        // Camada 2: Correção definitiva do Erro 153 do YouTube (Injeção de Referer, Origin e User-Agent limpo)
        sess.webRequest.onBeforeSendHeaders(
          { urls: YOUTUBE_REFERER_PATTERNS },
          (details, callback) => {
            const headers = { ...details.requestHeaders };
            const existingReferer = headers["Referer"] || headers["referer"] || "";
            if (!existingReferer || existingReferer.startsWith("file:") || existingReferer.startsWith("data:")) {
              headers["Referer"] = "https://www.youtube.com/";
            }
            if (headers["Origin"] === "null" || headers["origin"] === "null" || headers["Origin"]?.startsWith("file:")) {
              headers["Origin"] = "https://www.youtube.com";
            }
            headers["User-Agent"] = CLEAN_CHROME_MAC_UA;
            callback({ requestHeaders: headers });
          }
        );
      } catch {}
    })();
  }

  /**
   * Camada 3: Injeta filtro cosmético CSS e Auto-Skipper de anúncios (<60ms) nos frames do YouTube
   */
  public static attachToWebContents(contents: WebContents): void {
    contents.on("did-finish-load", () => {
      void contents.insertCSS(ADBLOCK_COSMETIC_CSS).catch(() => {});
      void contents.executeJavaScript(ADBLOCK_AUTO_SKIP_SCRIPT).catch(() => {});
      for (const frame of contents.mainFrame.framesInSubtree) {
        if (frame.url.includes("youtube.com") || frame.url.includes("youtube-nocookie.com")) {
          void frame.executeJavaScript(ADBLOCK_AUTO_SKIP_SCRIPT).catch(() => {});
        }
      }
    });

    contents.on("did-frame-finish-load", (_event, isMainFrame, frameProcessId, frameRoutingId) => {
      if (isMainFrame) return;
      try {
        const frame = contents.mainFrame.framesInSubtree.find(
          (f) => f.processId === frameProcessId && f.routingId === frameRoutingId
        );
        if (frame && (frame.url.includes("youtube.com") || frame.url.includes("youtube-nocookie.com"))) {
          void frame.executeJavaScript(ADBLOCK_AUTO_SKIP_SCRIPT).catch(() => {});
        }
      } catch {}
    });
  }
}
