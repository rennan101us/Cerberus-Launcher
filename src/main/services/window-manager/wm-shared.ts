import type { ChatWindowState } from "@types";

export const isLinuxWayland =
  process.platform === "linux" &&
  (process.env.XDG_SESSION_TYPE === "wayland" ||
    Boolean(process.env.WAYLAND_DISPLAY));

export const EMPTY_CHAT_WINDOW_STATE: ChatWindowState = {
  activeFriendId: null,
  openFriendIds: [],
};

export const FRIENDS_WINDOW_SHOW_FALLBACK_MS = 400;

export const FRIENDS_WINDOW_MIN_SIZE = { width: 260, height: 360 };

export const CHAT_WINDOW_MIN_SIZE = { width: 400, height: 420 };

export interface CreateMainWindowOptions {
  forceBigPicture?: boolean;
}
