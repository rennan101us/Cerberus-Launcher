import type { StoreProvider, UserFriend } from "@types";

export const COPIED_FEEDBACK_MS = 1200;

export const electron = globalThis.electron as Electron;

export type FriendImageSize = { width: number; height: number };

export const FRIEND_AVATAR_IMAGE_SIZE = { width: 80, height: 80 };

export const PROFILE_AVATAR_IMAGE_SIZE = { width: 112, height: 112 };

export const FRIEND_IMAGE_PROCESSING_BATCH_SIZE = 6;

export const ONLINE_SKELETON_ROWS = [
  [128, 92],
  [96, 52],
  [150, 108],
];

export const OFFLINE_SKELETON_ROWS = [
  [112, 48],
  [140, 48],
  [84, 48],
  [124, 48],
];

export const SKELETON_FADE_FROM_ROW = 3;

export const SKELETON_FADE_STEP = 0.25;

export const SKELETON_ROW_STAGGER_MS = 90;

export const MAX_UNREAD_BADGE_COUNT = 99;

export type SectionTone = "online" | "offline";

export const isRemoteImageUrl = (
  imageUrl: string | null | undefined
): imageUrl is string =>
  Boolean(imageUrl?.startsWith("http://") || imageUrl?.startsWith("https://"));

export const getProcessedImageKey = (imageUrl: string, size: FriendImageSize) =>
  `${size.width}x${size.height}:${imageUrl}`;

export const getFriendProvider = (friend: {
  id: string;
  provider?: StoreProvider;
}): StoreProvider => {
  if (friend.provider) return friend.provider;
  return friend.id.startsWith("epic:") ? "epic" : "steam";
};

export const getFriendStatusText = (
  friend: UserFriend,
  onlineLabel: string,
  offlineLabel: string
) => {
  if (!friend.isOnline) return offlineLabel;
  if (friend.richPresence) return friend.richPresence;
  switch (friend.personaState) {
    case "away":
      return "Ausente";
    case "snooze":
      return "Inativo";
    case "busy":
      return "Ocupado";
    case "in-game":
      return "Em jogo";
    default:
      return onlineLabel;
  }
};

export interface FriendsWindowProps {
  docked?: boolean;
  onClose?: () => void;
  onOpenFriendChat?: (friend: UserFriend) => void;
}
