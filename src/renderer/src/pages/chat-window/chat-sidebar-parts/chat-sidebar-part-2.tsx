import { useTranslation } from "react-i18next";
import cn from "classnames";
import type { SocialFriendsFilter, UserFriend } from "@types";
import SteamLogo from "@renderer/assets/steam-logo.svg?react";
import EpicLogo from "@renderer/assets/epic-integration-logo.svg?react";
import { ChatFriendAvatar, ChatFriendStatus } from "../chat-friend-status";
import { ChatOfficialBadge } from "../chat-official-badge";
import { getConversationPreview, getLatestMessage, isOfficialAccount } from "../chat-sidebar-layout";
import type { ChatConversation } from "../chat-types";
import { usePreviewTime, getFriendProvider } from "./chat-sidebar-part-1";
import type { ChatSidebarRowProps } from "./chat-sidebar-part-1";

export function ChatSidebarRow({
  conversation,
  isActive,
  rowRef,
  onSelect,
}: Readonly<ChatSidebarRowProps>) {
  const { t } = useTranslation("chat_window");
  const formatTime = usePreviewTime();
  const { friend, isTyping, unreadCount } = conversation;
  const isOfficial = isOfficialAccount(friend);
  const provider = getFriendProvider(friend);

  const hasUnread = !isActive && unreadCount > 0;
  const preview = getConversationPreview(conversation);
  const time = formatTime(getLatestMessage(conversation)?.createdAt);

  const renderPreview = () => {
    if (isTyping) return <ChatFriendStatus friend={friend} isTyping />;
    if (!preview) {
      // The official account is neither online nor offline.
      if (isOfficial) {
        return (
          <span className="chat-window__sidebar-preview">
            {t("official_subtitle")}
          </span>
        );
      }
      return <ChatFriendStatus friend={friend} />;
    }

    const prefix =
      preview.kind !== "removed" && preview.fromMe ? `${t("you")}: ` : "";

    switch (preview.kind) {
      case "text":
        return (
          <span className="chat-window__sidebar-preview">
            {prefix}
            {preview.text}
          </span>
        );
      case "images":
        return (
          <span className="chat-window__sidebar-preview">
            {prefix}
            {t("quoted_images", { count: preview.count })}
          </span>
        );
      case "removed":
        return (
          <span className="chat-window__sidebar-preview chat-window__sidebar-preview--removed">
            {t("message_removed")}
          </span>
        );
    }
  };

  return (
    <div
      ref={rowRef}
      className={cn("chat-window__sidebar-row", {
        "chat-window__sidebar-row--active": isActive,
        "chat-window__sidebar-row--unread": hasUnread,
      })}
    >
      <button
        type="button"
        className="chat-window__sidebar-row-button"
        onClick={onSelect}
        aria-label={
          isOfficial
            ? `${friend.displayName} · ${t("official_account")}`
            : friend.displayName
        }
        aria-current={isActive ? "true" : undefined}
      >
        <ChatFriendAvatar friend={friend} size={40} />
        <span className="chat-window__sidebar-row-details">
          <span className="chat-window__sidebar-row-top">
            <span className="chat-window__sidebar-row-name">
              <span className="chat-window__sidebar-row-name-text">
                {friend.displayName}
              </span>
              {isOfficial && <ChatOfficialBadge size={14} />}
              {provider && (
                <span
                  className={cn(
                    "chat-window__provider-badge",
                    `chat-window__provider-badge--${provider}`
                  )}
                  title={provider === "steam" ? "Steam" : "Epic Games"}
                >
                  {provider === "steam" ? (
                    <SteamLogo width={10} height={10} />
                  ) : (
                    <EpicLogo width={10} height={10} />
                  )}
                </span>
              )}
            </span>
            {time && (
              <span className="chat-window__sidebar-row-time">{time}</span>
            )}
          </span>
          <span className="chat-window__sidebar-row-bottom">
            {renderPreview()}
            {hasUnread && (
              <span
                className="chat-window__unread-badge"
                aria-label={t("unread_count", { count: unreadCount })}
              >
                {unreadCount}
              </span>
            )}
          </span>
        </span>
      </button>
    </div>
  );
}

export interface ChatSidebarProps {
  conversations: ChatConversation[];
  activeId: string | null;
  onSelect: (friendId: string) => void;
  /** Friends the new conversation panel offers. */
  friends: UserFriend[];
  onRefreshFriends: () => void;
  onOpenConversation: (friend: UserFriend) => void;
  filter?: SocialFriendsFilter;
  onFilterChange?: (filter: SocialFriendsFilter) => void;
}
