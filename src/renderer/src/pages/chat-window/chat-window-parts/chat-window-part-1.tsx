import type { UserFriend } from "@types";
import type { ChatConversation } from "../chat-types";

export const electron = globalThis.electron as Electron;

export const isStoreFriendId = (friendId: string) =>
  friendId.startsWith("steam:") || friendId.startsWith("epic:");

export const createConversation = (friend: UserFriend): ChatConversation => ({
  friend,
  messages: [],
  isTyping: false,
  unreadCount: 0,
  draft: "",
  draftImages: [],
  replyToSeq: null,
  canSend: true,
  loadState: "idle",
  hasMoreBefore: false,
  isLoadingOlder: false,
  gapAfterSeq: null,
});

export interface ChatWindowProps {
  docked?: boolean;
  initialOpenFriendId?: string | null;
  initialOpenFriend?: UserFriend | null;
  onClose?: () => void;
  onBackToFriends?: () => void;
  onOpenGamePath?: (path: string) => void;
}
