import type {
  ChatMessagesPage,
  OfficialMessagesPage,
  UserFriend,
} from "@types";

import type { ChatConversation } from "./chat-types";
import { toChatMessage } from "./chat-state.js";

const OFFICIAL_AVATAR_URL = new URL(
  "../../assets/cerberus-brand-mark.svg",
  import.meta.url
).href;

export const toOfficialFriend = (
  sender: OfficialMessagesPage["sender"]
): UserFriend => ({
  id: sender.id,
  displayName: /^hydra(?: launcher| team| official)?$/i.test(
    sender.displayName.trim()
  )
    ? "Cerberus"
    : sender.displayName,
  profileImageUrl: OFFICIAL_AVATAR_URL,
  backgroundImageUrl: null,
  currentGame: null,
  isOnline: false,
  isOfficial: true,
});

// A Cloudflare error page once reached the launcher as API data, so the shape
// is checked before it can reach the conversation list.
export const isOfficialMessagesPage = (
  value: unknown
): value is OfficialMessagesPage => {
  const page = value as Partial<OfficialMessagesPage> | null;

  return (
    typeof page === "object" &&
    page !== null &&
    Array.isArray(page.messages) &&
    typeof page.sender?.id === "string" &&
    typeof page.sender.displayName === "string" &&
    Number.isSafeInteger(page.unreadCount)
  );
};

/** The official page in the shape the chat's history loading works with. */
export const toChatMessagesPage = (
  page: OfficialMessagesPage,
  afterSeq?: number
): ChatMessagesPage => ({
  messages: page.messages
    .filter(({ seq }) => afterSeq === undefined || seq > afterSeq)
    .map(({ id, seq, senderId, body, createdAt, attachments }) => ({
      seq,
      senderId,
      body,
      clientNonce: id,
      createdAt,
      attachments,
    })),
  hasMore: afterSeq === undefined && page.hasMoreBefore,
  canSend: false,
  lastReadSeq: 0,
  unreadCount: page.unreadCount,
});

/**
 * Replaces the official conversation with the latest page; older messages
 * page in again on scroll, so retracted ones never linger. With no visible
 * messages the row goes away.
 */
export const applyOfficialPage = (
  conversations: ChatConversation[],
  page: OfficialMessagesPage,
  createConversation: (friend: UserFriend) => ChatConversation
): ChatConversation[] => {
  const others = conversations.filter(
    ({ friend }) => friend.id !== page.sender.id
  );
  if (page.messages.length === 0) return others;

  const friend = toOfficialFriend(page.sender);
  const existing = conversations.find(
    (conversation) => conversation.friend.id === page.sender.id
  );
  const messages = toChatMessagesPage(page).messages.map((message) =>
    toChatMessage(message, friend.id, true)
  );

  return [
    {
      ...(existing ?? createConversation(friend)),
      friend,
      messages,
      unreadCount: page.unreadCount,
      canSend: false,
      loadState: "loaded",
      hasMoreBefore: page.hasMoreBefore,
      isLoadingOlder: false,
      gapAfterSeq: null,
    },
    ...others,
  ];
};
