import { shell } from "electron";
import { registerEvent } from "../register-event";
import { parseExternalUrl } from "@main/helpers/external-url";
import { logger } from "@main/services";
import { BrowserTabManager } from "@main/services/browser/browser-tab-manager";
import { PipWindowService } from "@main/services/pip/pip-window-service";

const LOGGED_ADDRESS_MAX_LENGTH = 200;

function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = parsed.pathname.slice(1).split("/")[0];
      return id && id.length >= 8 ? id : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      if (parsed.pathname === "/watch") {
        return parsed.searchParams.get("v");
      }
      const match = parsed.pathname.match(/^\/(?:shorts|embed|live)\/([^/?#]+)/);
      if (match?.[1]) return match[1];
    }
  } catch {
    return null;
  }
  return null;
}

const openExternal = async (
  _event: Electron.IpcMainInvokeEvent,
  src: string,
  options?: { forceExternal?: boolean }
) => {
  const url = parseExternalUrl(src);

  if (!url) {
    logger.warn("Refused to open a non-web address externally", {
      src: String(src).slice(0, LOGGED_ADDRESS_MAX_LENGTH),
    });
    return;
  }

  if (options?.forceExternal) {
    await shell.openExternal(url);
    return;
  }

  const youtubeId = extractYouTubeVideoId(url);
  if (youtubeId) {
    PipWindowService.openVideo(youtubeId);
    return;
  }

  await BrowserTabManager.openTab(url);
};

registerEvent("openExternal", openExternal);
