import type { WebContents } from "electron";

export async function getTitle(wc: WebContents): Promise<string> {
  return wc
    .executeJavaScript(
      `document.querySelector("#movie_player")?.getVideoData?.()?.title || ""`
    )
    .catch(() => "");
}

export async function getVideoInfo(
  wc: WebContents
): Promise<{ title: string; qualities: string[] }> {
  return wc
    .executeJavaScript(
      `(() => {
      const player = document.querySelector("#movie_player");
      const title = player?.getVideoData?.()?.title || document.title.replace(/ - YouTube$/, "");
      const settings = player?.querySelector(".ytp-settings-button");
      if (!settings) return { title, qualities: [] };
      if (settings.getAttribute("aria-expanded") !== "true") settings.click();
      const menu = player.querySelector(".ytp-settings-menu");
      const quality = [...(menu?.querySelectorAll(".ytp-menuitem") || [])].at(-1);
      if (quality?.querySelector(".ytp-menuitem-content")?.textContent?.match(/auto|\\d+p/i)) quality.click();
      const qualities = [...(menu?.querySelectorAll(".ytp-menuitem") || [])]
        .map(item => item.textContent.trim())
        .filter(label => /^(?:\\d+p|auto|autom.tico)/i.test(label));
      return { title, qualities };
    })()`
    )
    .catch(() => ({ title: "", qualities: [] }));
}

export async function selectQuality(
  wc: WebContents,
  label: string
): Promise<boolean> {
  if (typeof label !== "string") return false;
  return wc
    .executeJavaScript(
      `(() => {
      const player = document.querySelector("#movie_player");
      const menu = player?.querySelector(".ytp-settings-menu");
      const item = [...(menu?.querySelectorAll(".ytp-menuitem") || [])]
        .find(item => item.textContent.trim() === ${JSON.stringify(label)});
      if (!item) return false;
      item.click();
      player.querySelector(".ytp-settings-button[aria-expanded=true]")?.click();
      return true;
    })()`
    )
    .catch(() => false);
}

export async function nativeQuality(
  wc: WebContents,
  action: "open" | "previous" | "next" | "select" | "close"
): Promise<boolean> {
  return wc
    .executeJavaScript(
      `(() => {
      const action = ${JSON.stringify(action)};
      const root = document.documentElement;
      const player = document.querySelector("#movie_player");
      const menu = player?.querySelector(".ytp-settings-menu");
      const settings = player?.querySelector(".ytp-settings-button");
      if (!settings || !menu) return false;
      if (action === "close") {
        if (settings.getAttribute("aria-expanded") === "true") settings.click();
        delete root.dataset.cerberusQuality;
        return true;
      }
      if (action === "open") {
        if (settings.getAttribute("aria-expanded") !== "true") settings.click();
        const entries = [...menu.querySelectorAll(".ytp-menuitem")];
        const quality = entries.find(item => /quality|qualidade/i.test(item.querySelector(".ytp-menuitem-label")?.textContent ?? ""));
        if (quality) quality.click();
        root.dataset.cerberusQuality = "0";
      }
      const rows = [...menu.querySelectorAll(".ytp-menuitem")];
      if (!rows.length) return false;
      let index = Number(root.dataset.cerberusQuality || 0);
      rows.forEach(item => item.style.removeProperty("outline"));
      if (action === "previous") index = (index + rows.length - 1) % rows.length;
      if (action === "next") index = (index + 1) % rows.length;
      if (action === "select") {
        const row = rows[index];
        if (!row || !/^(?:[0-9]+p|auto|autom.tico)/i.test(row.textContent.trim())) return false;
        row.click();
        if (settings.getAttribute("aria-expanded") === "true") settings.click();
        delete root.dataset.cerberusQuality;
        return true;
      }
      root.dataset.cerberusQuality = String(index);
      rows[index]?.style.setProperty("outline", "2px solid white", "important");
      rows[index]?.scrollIntoView({ block: "nearest" });
      return true;
    })()`
    )
    .catch(() => false);
}

export const DIRECT_PLAYER_CSS = `
  html, body {
    overflow: hidden !important;
    background: #000 !important;
    width: 100% !important;
    height: 100% !important;
    margin: 0 !important;
    padding: 0 !important;
  }
  #masthead-container, ytd-masthead, #secondary, #below, #related,
  #comments, #chat, tp-yt-app-drawer, ytd-mini-guide-renderer,
  ytd-merch-shelf-renderer, ytd-engagement-panel-section-list-renderer,
  ytd-watch-next-secondary-results-renderer, .ytp-fullscreen-button,
  ytd-consent-bump-v2-lightbox, tp-yt-paper-dialog, ytd-popup-container,
  .ytp-pause-overlay, .ytp-ce-element, .ytp-youtube-button {
    display: none !important;
  }
  #movie_player {
    position: fixed !important;
    inset: 0 !important;
    width: 100vw !important;
    height: 100vh !important;
    max-width: none !important;
    max-height: none !important;
    z-index: 99999 !important;
    background: #000 !important;
  }
  #movie_player .html5-video-container,
  #movie_player video.html5-main-video {
    width: 100% !important;
    height: 100% !important;
    left: 0 !important;
    top: 0 !important;
    object-fit: contain !important;
  }
`;

export function buildDirectInlineVideoUrl(
  youtubeId: string,
  startSec?: number
): string {
  const cleanId = encodeURIComponent(youtubeId.trim());
  const start =
    typeof startSec === "number" && Number.isFinite(startSec) && startSec > 1
      ? `&t=${Math.floor(startSec)}s`
      : "";
  return `https://www.youtube.com/watch?v=${cleanId}&autoplay=1${start}`;
}

