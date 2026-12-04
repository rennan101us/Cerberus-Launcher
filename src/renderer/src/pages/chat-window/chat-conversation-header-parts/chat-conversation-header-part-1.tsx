import type { StoreProvider, UserFriend } from "@types";

export const electron = globalThis.electron as Electron;

export const getFriendProvider = (friend: UserFriend): StoreProvider =>
  friend.provider ?? (friend.id.startsWith("epic:") ? "epic" : "steam");

export interface ChatConversationHeaderProps {
  /** Null before the first conversation opens: only the window controls show. */
  friend: UserFriend | null;
  isTyping: boolean;
  isFloatingLayout?: boolean;
  hideWindowControls?: boolean;
  compactActions?: boolean;
  onOpenGamePath?: (path: string) => void;
  onToggleFloatingLayout?: () => void;
  onMinimize: () => void;
  onCloseWindow: () => void;
}
