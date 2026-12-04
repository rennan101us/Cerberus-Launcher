import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeftIcon, SearchIcon } from "@primer/octicons-react";
import cn from "classnames";
import { SETTLE_MS, ChatPickerOption } from "./chat-new-conversation-part-1";
import type { ChatNewConversationPanelProps } from "./chat-new-conversation-part-1";

export function ChatNewConversationPanel({
  friends,
  openFriendIds,
  onPick,
  onClose,
}: Readonly<ChatNewConversationPanelProps>) {
  const { t } = useTranslation("chat_window");

  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [isSettled, setIsSettled] = useState(false);

  useEffect(() => {
    inputRef.current?.focus();

    const timer = window.setTimeout(() => setIsSettled(true), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  // Escape works wherever focus is in the panel.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const normalizedQuery = query.trim().toLocaleLowerCase();

  // Online friends first, each group in the order the API returns.
  const matches = useMemo(
    () =>
      friends
        .filter((friend) =>
          friend.displayName.toLocaleLowerCase().includes(normalizedQuery)
        )
        .sort(
          (a, b) => Number(Boolean(b.isOnline)) - Number(Boolean(a.isOnline))
        ),
    [friends, normalizedQuery]
  );

  const active = Math.min(activeIndex, matches.length - 1);

  useEffect(() => {
    optionRefs.current[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const handleSearchKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex(
        Math.min(Math.max(active + step, 0), Math.max(matches.length - 1, 0))
      );
      return;
    }

    if (event.key === "Enter" && matches[active]) {
      event.preventDefault();
      onPick(matches[active]);
    }
  };

  const getEmptyText = () =>
    normalizedQuery
      ? t("no_friends_match", { query: query.trim() })
      : t("no_friends_to_message");

  return (
    <div
      className={cn("chat-window__picker", {
        "chat-window__picker--settled": isSettled,
      })}
      role="dialog"
      aria-label={t("new_conversation")}
    >
      <div className="chat-window__sidebar-header">
        <button
          type="button"
          className="chat-window__icon-button chat-window__icon-button--small"
          onClick={onClose}
          title={t("back_to_conversations_shortcut")}
          aria-label={t("back_to_conversations")}
        >
          <ArrowLeftIcon size={16} />
        </button>
        <h1 className="chat-window__sidebar-title">{t("new_conversation")}</h1>
      </div>

      <label className="chat-window__emoji-search chat-window__sidebar-search">
        <SearchIcon size={14} className="chat-window__emoji-search-icon" />
        <input
          ref={inputRef}
          type="text"
          className="chat-window__emoji-search-input"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          placeholder={t("search_friends")}
          aria-label={t("search_friends")}
          onKeyDown={handleSearchKeyDown}
        />
      </label>

      <span className="chat-window__picker-title">{t("friends")}</span>

      {matches.length === 0 ? (
        <p className="chat-window__picker-empty">{getEmptyText()}</p>
      ) : (
        <div
          className="chat-window__picker-list"
          role="listbox"
          aria-label={t("friends")}
        >
          {matches.map((friend, index) => (
            <ChatPickerOption
              key={friend.id}
              friend={friend}
              index={index}
              isActive={index === active}
              isOpen={openFriendIds.has(friend.id)}
              query={normalizedQuery}
              openLabel={t("open_conversation")}
              optionRefs={optionRefs}
              onHover={setActiveIndex}
              onPick={onPick}
            />
          ))}
        </div>
      )}

      <p className="chat-window__picker-hint">{t("picker_hint")}</p>
    </div>
  );
}
