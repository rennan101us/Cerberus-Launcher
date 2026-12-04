import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PlusIcon, SearchIcon, XIcon } from "@primer/octicons-react";
import cn from "classnames";
import type { UserFriend } from "@types";
import { ChatNewConversationPanel } from "../chat-new-conversation";
import { CerberusAiAvatar } from "@renderer/components/cerberus-ai-avatar";
import { CHAT_SIDEBAR_WIDTH_STORAGE_KEY, clampChatSidebarWidth, filterConversations, getAdjacentConversationId, sortConversationsByActivity } from "../chat-sidebar-layout";
import { readStoredWidth, useRowReorderAnimation, getFriendProvider } from "./chat-sidebar-part-1";
import { ChatSidebarRow } from "./chat-sidebar-part-2";
import type { ChatSidebarProps } from "./chat-sidebar-part-2";

export function ChatSidebar({
  conversations,
  activeId,
  onSelect,
  friends,
  onRefreshFriends,
  onOpenConversation,
  filter = "all",
  onFilterChange,
}: Readonly<ChatSidebarProps>) {
  const { t } = useTranslation("chat_window");

  const [width, setWidth] = useState(readStoredWidth);
  const [windowWidth, setWindowWidth] = useState(() => window.innerWidth);
  const displayedWidth = clampChatSidebarWidth(width, windowWidth);
  const [isResizing, setIsResizing] = useState(false);
  const [query, setQuery] = useState("");
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  const searchRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef(new Map<string, HTMLElement>());
  useRowReorderAnimation(rowRefs.current);
  // The width at the last move is read back on release, which may land in
  // the same frame as the move, before React rerenders.
  const resizeRef = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
    width: number;
  } | null>(null);

  const openPicker = useCallback(() => {
    setIsPickerOpen(true);
    onRefreshFriends();
  }, [onRefreshFriends]);

  const closePicker = useCallback(() => setIsPickerOpen(false), []);

  const togglePicker = useCallback(() => {
    if (isPickerOpen) closePicker();
    else openPicker();
  }, [isPickerOpen, openPicker, closePicker]);

  // Like browser tabs: Ctrl+Tab and Ctrl+Shift+Tab cycle through every
  // conversation, filtered-out ones included. Ctrl+T starts a new one.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || !event.ctrlKey) return;

      if (event.key === "Tab") {
        // Switching would unmount an open dialog and lose what was typed.
        if (document.querySelector("[data-hydra-dialog]")) return;

        event.preventDefault();
        const nextId = getAdjacentConversationId(
          sortConversationsByActivity(conversations).map(
            (conversation) => conversation.friend.id
          ),
          activeId,
          event.shiftKey ? -1 : 1
        );
        if (nextId) onSelect(nextId);
        return;
      }

      if (!event.shiftKey && event.key.toLowerCase() === "t") {
        event.preventDefault();
        togglePicker();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [conversations, activeId, onSelect, togglePicker]);

  useEffect(() => {
    const updateWindowWidth = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", updateWindowWidth);
    return () => window.removeEventListener("resize", updateWindowWidth);
  }, []);

  const handleResizeStart = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: displayedWidth,
      width: displayedWidth,
    };
    setIsResizing(true);
  };

  const handleResizeMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;

    const next = clampChatSidebarWidth(
      resize.startWidth + event.clientX - resize.startX,
      window.innerWidth
    );
    resize.width = next;
    setWidth(next);
  };

  const handleResizeEnd = (event: React.PointerEvent<HTMLButtonElement>) => {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;

    resizeRef.current = null;
    setIsResizing(false);
    localStorage.setItem(CHAT_SIDEBAR_WIDTH_STORAGE_KEY, String(resize.width));
  };

  const pickFriend = (friend: UserFriend) => {
    onOpenConversation(friend);
    closePicker();
  };

  const visibleConversations = filterConversations(
    sortConversationsByActivity(conversations),
    query
  ).filter((conversation) => {
    if (conversation.friend.id === "cerberus-ai") return false;
    const provider = getFriendProvider(conversation.friend);
    if (filter === "online" && !conversation.friend.isOnline) return false;
    if (filter === "steam" && provider !== "steam") return false;
    if (filter === "epic" && provider !== "epic") return false;
    return true;
  });

  const renderRows = () =>
    visibleConversations.map((conversation) => (
      <ChatSidebarRow
        key={conversation.friend.id}
        conversation={conversation}
        isActive={conversation.friend.id === activeId}
        rowRef={(element) => {
          if (element) rowRefs.current.set(conversation.friend.id, element);
          else rowRefs.current.delete(conversation.friend.id);
        }}
        onSelect={() => onSelect(conversation.friend.id)}
      />
    ));

  const newConversationButton = (
    <button
      type="button"
      className={cn("chat-window__new-conversation-button", {
        "chat-window__new-conversation-button--open": isPickerOpen,
      })}
      onClick={togglePicker}
      title={t("new_conversation_shortcut")}
      aria-label={t("new_conversation")}
      aria-expanded={isPickerOpen}
    >
      <PlusIcon size={14} />
    </button>
  );

  return (
    <aside
      className={cn("chat-window__sidebar", {
        "chat-window__sidebar--resizing": isResizing,
      })}
      style={{ width: displayedWidth }}
      aria-label={t("conversations")}
    >
      {isPickerOpen ? (
        <ChatNewConversationPanel
          friends={friends}
          openFriendIds={
            new Set(conversations.map((conversation) => conversation.friend.id))
          }
          onPick={pickFriend}
          onClose={closePicker}
        />
      ) : (
        <>
          <div className="chat-window__sidebar-header">
            <div className="chat-window__sidebar-heading">
              <h1 className="chat-window__sidebar-title">{t("chats")}</h1>
              <span
                className="chat-window__sidebar-count"
                aria-label={t("open_conversations_count", {
                  count: conversations.length,
                })}
              >
                {conversations.length}
              </span>
            </div>
            {newConversationButton}
          </div>

          <label className="chat-window__emoji-search chat-window__sidebar-search">
            <SearchIcon size={14} className="chat-window__emoji-search-icon" />
            <input
              ref={searchRef}
              type="text"
              className="chat-window__emoji-search-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("search_conversations")}
              aria-label={t("search_conversations")}
              onKeyDown={(event) => {
                if (event.key === "Escape" && query) {
                  event.preventDefault();
                  setQuery("");
                }
              }}
            />
            {query && (
              <button
                type="button"
                className="chat-window__emoji-search-clear"
                onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
                aria-label={t("emoji_clear_search")}
              >
                <XIcon size={12} />
              </button>
            )}
          </label>

          {onFilterChange && (
            <div
              className="chat-window__sidebar-filters"
              role="tablist"
              aria-label="Filtrar conversas"
            >
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "online", label: "Online" },
                  { id: "steam", label: "Steam" },
                  { id: "epic", label: "Epic" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.id}
                  className={cn("chat-window__sidebar-filter", {
                    "chat-window__sidebar-filter--active": filter === tab.id,
                  })}
                  onClick={() => onFilterChange(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          <nav
            className="chat-window__sidebar-list"
            aria-label={t("conversations")}
          >
            {/* Cerberus AI Pinned Row */}
            <div
              className={cn("chat-window__sidebar-row-slot", {
                "chat-window__sidebar-row--active": activeId === "cerberus-ai",
              })}
            >
              <button
                type="button"
                className="chat-window__sidebar-row-button"
                onClick={() => onSelect("cerberus-ai")}
                aria-label="Cerberus AI"
                aria-current={activeId === "cerberus-ai" ? "true" : undefined}
              >
                <span className="chat-window__sidebar-row-avatar">
                  <CerberusAiAvatar size={40} animated dynamicScreenSide />
                </span>
                <span className="chat-window__sidebar-row-details">
                  <span className="chat-window__sidebar-row-top">
                    <span className="chat-window__sidebar-row-name">
                      <span className="chat-window__sidebar-row-name-text">
                        Cerberus AI
                      </span>
                    </span>
                  </span>
                  <span className="chat-window__sidebar-row-bottom">
                    <span className="chat-window__sidebar-preview">
                      Assistente Cerberus
                    </span>
                  </span>
                </span>
              </button>
            </div>

            {renderRows()}
            {visibleConversations.length === 0 && conversations.length > 0 && (
              <p className="chat-window__sidebar-empty">
                {t("no_conversations_match", { query: query.trim() })}
              </p>
            )}
          </nav>

          <button
            type="button"
            className="chat-window__sidebar-handle"
            aria-label={t("resize_sidebar")}
            title={t("resize_sidebar")}
            onPointerDown={handleResizeStart}
            onPointerMove={handleResizeMove}
            onPointerUp={handleResizeEnd}
            onPointerCancel={handleResizeEnd}
            onLostPointerCapture={handleResizeEnd}
          />
        </>
      )}
    </aside>
  );
}
