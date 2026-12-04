import type { StoreProvider, UserFriend } from "@types";

export const electron = globalThis.window.electron;

export const getFriendProvider = (friend: UserFriend): StoreProvider =>
  friend.provider ?? (friend.id.startsWith("epic:") ? "epic" : "steam");
