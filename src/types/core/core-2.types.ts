import type { Downloader } from "@shared";
import type { GameShop } from "../game.types";
import type { StoreProvider } from "../stores.types";
import type { ShopAssets } from "./core-1.types";
import type { FriendRequest } from "./core-3.types";

export interface GameRunning {
  id: string;
  title: string;
  iconUrl: string | null;
  customIconUrl?: string | null;
  coverImageUrl?: string | null;
  objectId: string;
  shop: GameShop;
  sessionDurationInMillis: number;
  recompilationSlug?: string;
}

export interface Steam250Game {
  title: string;
  objectId: string;
}

export interface SteamGame {
  id: number;
  name: string;
  clientIcon: string | null;
}

export type AppUpdaterEvent =
  | { type: "checking" }
  | {
      type: "update-available";
      info: { version: string; releaseUrl?: string; notes?: string };
    }
  | { type: "update-not-available"; currentVersion: string }
  | {
      type: "download-progress";
      percent: number;
      transferred: number;
      total: number;
    }
  | { type: "update-downloaded"; version?: string; filePath?: string }
  | { type: "error"; message: string };

export interface StartGameDownloadPayload {
  objectId: string;
  title: string;
  shop: GameShop;
  uri: string;
  parts?: string[];
  downloadPath: string;
  downloader: Downloader;
  automaticallyExtract: boolean;
  automaticallyDeleteArchiveFiles: boolean;
  fileSize?: string | null;
  fileIndices?: number[];
  selectedFilesSize?: number | null;
}

export interface UserFriend {
  id: string;
  displayName: string;
  profileImageUrl: string | null;
  backgroundImageUrl?: string | null;
  currentGame:
    | (ShopAssets & {
        sessionDurationInSeconds: number;
      })
    | null;
  isOnline?: boolean;
  /* The Hydra team's account: it messages users, nobody messages it. */
  isOfficial?: boolean;
  provider?: StoreProvider;
  externalId?: string;
  personaState?: "online" | "in-game" | "away" | "busy" | "snooze" | "offline";
  richPresence?: string | null;
  gameLobby?: {
    appId?: string;
    lobbyId?: string;
    connectString?: string;
    partyId?: string;
    joinable?: boolean;
  } | null;
}

export type UserPresenceStatus = "online" | "away" | "offline";

export interface UserFriends {
  totalFriends: number;
  friends: UserFriend[];
}

export interface ProfileFriends {
  totalFriends: number;
  onlineFriends: number;
  friends: UserFriend[];
}

export interface FriendsSnapshot {
  friends: UserFriend[];
  onlineFriends: number;
  friendRequests: FriendRequest[];
}

export interface UserBlocks {
  totalBlocks: number;
  blocks: UserFriend[];
}

export interface FriendRequestSync {
  friendRequestCount: number;
}

export interface FriendPresenceSync {
  friendId: string;
  isOnline: boolean;
  personaState?: UserFriend["personaState"];
  currentGame?: UserFriend["currentGame"];
  richPresence?: string | null;
  gameLobby?: UserFriend["gameLobby"];
}

export interface ChatReplyDto {
  senderId: string;
  /* Empty when `hidden` is true, or when the message is images only. */
  body: string;
  /* Removed by moderation. */
  hidden?: boolean;
  /* Images on the replied-to message. */
  attachmentCount?: number;
}

export type ChatAttachmentContentType =
  | "image/jpeg"
  | "image/png"
  | "image/gif";

export interface ChatAttachmentDto {
  id: string;
  contentType: ChatAttachmentContentType;
  /* Null while the image is still being checked. */
  width: number | null;
  height: number | null;
  spoiler: boolean;
  /* Signed for at least a day; null when moderation removed the message. */
  url: string | null;
}

export interface ChatMessageDto {
  seq: number;
  senderId: string;
  /* Empty when `hidden` is true, or when the message is images only. */
  body: string;
  /* Removed by moderation. Realtime messages leave it out. */
  hidden?: boolean;
  clientNonce: string;
  createdAt: string;
  /* Seq of the message this one replies to. */
  replyToSeq?: number | null;
  /* The replied-to message; null once it is past chat retention. */
  replyTo?: ChatReplyDto | null;
  /* Oldest first, at most one per user. Realtime messages leave it out. */
  reactions?: ChatReactionDto[];
  /* In the order they were sent. */
  attachments?: ChatAttachmentDto[];
  invite?: import("../stores.types").SocialGameInvite;
}

export type ChatPendingMessageStatus = "checking" | "blocked" | "failed";

export interface ChatPendingMessageDto {
  clientNonce: string;
  status: ChatPendingMessageStatus;
  body: string;
  replyToSeq: number | null;
  createdAt: string;
  attachments: ChatAttachmentDto[];
}

export interface ChatAttachmentReservation {
  id: string;
  uploadUrl: string;
  expiresAt: string;
}

export interface ChatAttachmentUploadRequest {
  friendId: string;
  /* Chosen by the caller; progress events carry it back. */
  uploadId: string;
  contentType: ChatAttachmentContentType;
  bytes: ArrayBuffer;
}

export interface ChatAttachmentUploadProgress {
  uploadId: string;
  loaded: number;
  total: number;
}

export interface ChatReactionDto {
  userId: string;
  emoji: string;
  updatedAt: string;
}

export interface ChatMessageReactionsDto {
  seq: number;
  reactions: ChatReactionDto[];
}

export interface ChatMessagesPage {
  messages: ChatMessageDto[];
  hasMore: boolean;
  canSend: boolean;
  lastReadSeq: number;
  unreadCount: number;
  /* The user's own held messages, oldest first. Empty for paged requests. */
  pendingMessages?: ChatPendingMessageDto[];
}

export interface ChatConversationDto {
  friendId: string;
  /* As in the friends list, whatever the friend's visibility or relationship. */
  friend: {
    id: string;
    displayName: string;
    profileImageUrl: string | null;
    isOfficial?: boolean;
    provider?: StoreProvider;
    externalId?: string;
  };
  lastMessage: ChatReplyDto & {
    seq: number;
    createdAt: string;
  };
  lastMessageAt: string;
  lastReadSeq: number;
  unreadCount: number;
  canSend: boolean;
}

export interface ChatConversationsPage {
  conversations: ChatConversationDto[];
  /* Null on the last page. */
  nextCursor: string | null;
}

export interface ChatUnreadSummary {
  totalUnread: number;
  conversations: {
    friendId: string;
    unreadCount: number;
    lastMessageAt: string;
  }[];
}

export interface ChatUnreadState {
  totalUnread: number;
  byFriend: Record<string, number>;
  lastMessageAtByFriend?: Record<string, string>;
  /* Bumped by each official messages poll, so an open chat window refetches. */
  officialRevision?: number;
}

export interface OfficialMessageDto {
  id: string;
  seq: number;
  senderId: string;
  body: string;
  locale: string;
  attachments: ChatAttachmentDto[];
  createdAt: string;
  isUnread: boolean;
}
