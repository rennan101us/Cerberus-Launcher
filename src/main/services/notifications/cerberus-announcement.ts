import { randomUUID } from "node:crypto";
import type { CerberusAnnouncement } from "@types";
import { WindowManager } from "../window-manager";

const getAnnouncementWindow = () => {
  const window = WindowManager.mainWindow;
  return window && !window.isDestroyed() && !window.webContents.isLoadingMainFrame()
    ? window
    : null;
};

export const isCerberusDrawerFocused = () =>
  getAnnouncementWindow()?.isFocused() ?? false;

export function publishCerberusAnnouncement({
  title,
  description,
  url = null,
}: Pick<CerberusAnnouncement, "title" | "description"> & { url?: string | null }) {
  const window = getAnnouncementWindow();
  if (!window) return;

  window.webContents.send("on-cerberus-announcement", {
    id: randomUUID(),
    title,
    description,
    url,
  } satisfies CerberusAnnouncement);
}
