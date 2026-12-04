import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import cn from "classnames";
import { useFeature } from "@renderer/hooks/use-feature";
import type { ChatConversationsPage, SocialFriendsFilter, UserFriend } from "@types";
import { ChatConversationView } from "../chat-conversation";
import { ChatConversationHeader } from "../chat-conversation-header";
import { CerberusAgentChatView } from "../cerberus-agent-chat-view";
import { ChatSidebar } from "../chat-sidebar";
import { dropAbandonedConversations, toConversationLastMessage } from "../chat-sidebar-layout";
import { playMessageSound } from "../chat-sounds";
import type { ChatConversation } from "../chat-types";
import { useChat } from "../use-chat";
import "../chat-window.scss";
import { createConversation, electron, isStoreFriendId } from "./chat-window-part-1";
import type { ChatWindowProps } from "./chat-window-part-1";

export default function ChatWindow({
  docked = false,
  initialOpenFriendId = null,
  initialOpenFriend = null,
  onClose,
  onBackToFriends,
  onOpenGamePath,
}: Readonly<ChatWindowProps> = {}) {
  const { t } = useTranslation("chat_window");
  const { isFeatureEnabled, Feature } = useFeature();

  const [conversations, setConversations] = useState<ChatConversation[]>(() =>
    initialOpenFriend && initialOpenFriend.id !== "cerberus-ai"
      ? [createConversation(initialOpenFriend)]
      : []
  );
  const [activeId, setActiveId] = useState<string | null>(
    initialOpenFriend?.id ?? initialOpenFriendId
  );
  const [dockedView, setDockedView] = useState<"list" | "conversation">(
    initialOpenFriend || initialOpenFriendId ? "conversation" : "list"
  );
  // Who the new conversation picker offers.
  const [friends, setFriends] = useState<UserFriend[]>([]);
  const [filter, setFilter] = useState<SocialFriendsFilter>("all");
  const [isFloatingLayout, setIsFloatingLayout] = useState(false);

  useEffect(() => {
    if (!docked) return;
    if (initialOpenFriend) {
      if (initialOpenFriend.id !== "cerberus-ai") {
        setConversations((current) => {
          const exists = current.some(
            (c) => c.friend.id === initialOpenFriend.id
          );
          if (exists) {
            return current.map((c) =>
              c.friend.id === initialOpenFriend.id
                ? { ...c, friend: { ...c.friend, ...initialOpenFriend } }
                : c
            );
          }
          return [createConversation(initialOpenFriend), ...current];
        });
      }
      setActiveId(initialOpenFriend.id);
      setDockedView("conversation");
      return;
    }
    if (initialOpenFriendId) {
      setActiveId(initialOpenFriendId);
      setDockedView("conversation");
    }
  }, [docked, initialOpenFriend, initialOpenFriendId]);

  const toggleFloatingLayout = useCallback((forceValue?: boolean) => {
    setIsFloatingLayout((prev) => {
      const next = typeof forceValue === "boolean" ? forceValue : !prev;
      document.documentElement.classList.toggle("chat-floating-transparent", next);
      document.body.classList.toggle("chat-floating-transparent", next);
      void electron.setChatFloatingMode?.(next);
      window.dispatchEvent(
        new CustomEvent("cerberus:chat-layout-changed", { detail: next })
      );
      return next;
    });
  }, []);

  useEffect(() => {
    const onToggleReq = (e: Event) => {
      const custom = e as CustomEvent<boolean | undefined>;
      toggleFloatingLayout(custom.detail);
    };
    window.addEventListener("cerberus:toggle-chat-layout", onToggleReq);
    return () => {
      window.removeEventListener("cerberus:toggle-chat-layout", onToggleReq);
      document.documentElement.classList.remove("chat-floating-transparent");
      document.body.classList.remove("chat-floating-transparent");
    };
  }, [toggleFloatingLayout]);

  const listRequestIdRef = useRef(0);

  const loadConversations = useCallback(async () => {
    const requestId = ++listRequestIdRef.current;
    let listed: ChatConversationsPage["conversations"] = [];

    try {
      const page = await electron.socialGetConversations();
      listed = page.conversations;
    } catch {
      // The sidebar still shows whatever was opened; the next open retries.
      return;
    }
    if (requestId !== listRequestIdRef.current) return;

    setConversations((current) => {
      const openIds = new Set(
        current.map((conversation) => conversation.friend.id)
      );
      const listedById = new Map(listed.map((dto) => [dto.friendId, dto]));

      const open = current.map((conversation) => {
        const dto = listedById.get(conversation.friend.id);
        return dto
          ? {
              ...conversation,
              friend: { ...conversation.friend, ...dto.friend },
              lastMessage: toConversationLastMessage(dto),
              canSend: dto.canSend,
            }
          : conversation;
      });

      const rest = listed
        .filter((dto) => !openIds.has(dto.friendId))
        .map((dto) => ({
          ...createConversation({
            ...dto.friend,
            currentGame: null,
            backgroundImageUrl: null,
            isOnline: false,
          }),
          lastMessage: toConversationLastMessage(dto),
          unreadCount: dto.unreadCount,
          canSend: dto.canSend,
        }));

      return [...open, ...rest];
    });

    setActiveId((activeId) => activeId ?? listed[0]?.friendId ?? null);
  }, []);

  const updateConversation = useCallback(
    (
      friendId: string,
      update: (conversation: ChatConversation) => ChatConversation
    ) => {
      setConversations((current) =>
        current.map((conversation) =>
          conversation.friend.id === friendId
            ? update(conversation)
            : conversation
        )
      );
    },
    []
  );

  const chat = useChat({ conversations, activeId, updateConversation });

  // Images that finish preparing after their conversation closed are freed,
  // not kept.
  const openIdsRef = useRef(new Set<string>());
  const preparingImagesRef = useRef(new Map<string, number>());
  useEffect(() => {
    openIdsRef.current = new Set(
      conversations.map((conversation) => conversation.friend.id)
    );
  }, [conversations]);

  // Friend updates arrive in bursts; only the latest refresh may write, so a
  // slow, older response can't roll presence back.
  const friendsRequestIdRef = useRef(0);

  // Keeps presence and "playing" status of open conversations and the new
  // conversation picker current.
  const refreshFriends = useCallback(async () => {
    const requestId = ++friendsRequestIdRef.current;

    try {
      const response = await electron.socialGetFriends();
      if (requestId !== friendsRequestIdRef.current) return;

      setFriends(response.friends);

      const friendsById = new Map(
        response.friends.map((friend) => [friend.id, friend])
      );

      setConversations((current) =>
        current.map((conversation) => {
          const friend = friendsById.get(conversation.friend.id);
          return friend
            ? { ...conversation, friend: { ...conversation.friend, ...friend } }
            : conversation;
        })
      );
    } catch {
      // ignore transient errors; the next update will retry
    }
  }, []);

  const openPendingConversations = useCallback(async () => {
    const pending = await electron.consumePendingChatFriends();
    const last = pending.at(-1);
    if (!last) return;

    // Conversations opened in the background for a message the user hasn't
    // seen start with its unread badge.
    const unread = pending.some((entry) => entry.isBackground)
      ? await electron.getChatUnreadState().catch(() => null)
      : null;

    setConversations((current) =>
      pending
        .filter((entry) => entry.friend.id !== "cerberus-ai")
        .reduce((next, { friend, isBackground }) => {
        const existing = next.find(
          (conversation) => conversation.friend.id === friend.id
        );

        if (!existing) {
          return [
            {
              ...createConversation(friend),
              unreadCount: isBackground
                ? Math.max(unread?.byFriend[friend.id] ?? 0, 1)
                : 0,
            },
            ...next,
          ];
        }

        // An open conversation already counts its own unread messages.
        if (isBackground) return next;

        return next.map((conversation) =>
          conversation === existing
            ? {
                ...conversation,
                friend: { ...conversation.friend, ...friend },
                unreadCount: 0,
              }
            : conversation
        );
      }, current)
    );

    // A background open leaves the active conversation in place; it only gets
    // picked when no conversation is open yet.
    const foreground = pending.findLast((entry) => !entry.isBackground);
    setActiveId(
      (activeId) => foreground?.friend.id ?? activeId ?? last.friend.id
    );

    // The opener's copy can be stale, and one built from a message
    // notification has no presence or game at all. Realtime events only report
    // changes, so fetch the current state once.
    void refreshFriends();
  }, [refreshFriends]);

  useEffect(() => {
    document.title = t("title");
  }, [t]);

  // Chromium can move focus to the first conversation as the window opens,
  // ringed as if the user had tabbed there. The ring waits for a real Tab
  // press.
  const [isKeyboardNavigating, setIsKeyboardNavigating] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Alt+Tab belongs to the OS window switcher, Ctrl+Tab to the
      // conversations.
      if (event.key === "Tab" && !event.altKey && !event.ctrlKey) {
        setIsKeyboardNavigating(true);
      }
    };
    const handlePointerDown = () => setIsKeyboardNavigating(false);

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, []);

  useEffect(() => {
    openPendingConversations();
    void loadConversations()
      .then(() => refreshFriends())
      .catch(() => {});

    const unsubscribePending = electron.onChatFriendsPending(() => {
      openPendingConversations();
    });
    // The main process decides when a message is worth a sound (see
    // showChatNotification); this window just plays it.
    const unsubscribeSound = electron.onChatMessageSound(() => {
      void playMessageSound();
    });
    const unsubscribeFriends = electron.onFriendsUpdated(() => {
      void refreshFriends();
    });
    const unsubscribeResync = electron.onChatResync(() => {
      void loadConversations();
    });
    const unsubscribePresence = electron.onFriendPresence((presence) => {
      updateConversation(presence.friendId, (conversation) => ({
        ...conversation,
        friend: {
          ...conversation.friend,
          isOnline: presence.isOnline,
          personaState:
            presence.personaState ?? conversation.friend.personaState,
          currentGame:
            presence.currentGame !== undefined
              ? presence.currentGame
              : conversation.friend.currentGame,
          richPresence:
            presence.richPresence !== undefined
              ? presence.richPresence
              : conversation.friend.richPresence,
          gameLobby:
            presence.gameLobby !== undefined
              ? presence.gameLobby
              : conversation.friend.gameLobby,
        },
      }));
    });

    return () => {
      unsubscribePending();
      unsubscribeSound();
      unsubscribeFriends();
      unsubscribeResync();
      unsubscribePresence();
    };
  }, [
    loadConversations,
    openPendingConversations,
    refreshFriends,
    updateConversation,
  ]);

  useEffect(() => {
    const unsubscribe = (electron as any).onAgentWakeShortcut?.(() => {
      setActiveId("cerberus-ai");
    });
    return () => {
      unsubscribe?.();
    };
  }, []);

  const handleSelect = (friendId: string) => {
    setActiveId(friendId);
    setConversations((current) =>
      dropAbandonedConversations(
        current,
        friendId,
        new Set(preparingImagesRef.current.keys())
      )
    );
    updateConversation(friendId, (conversation) => ({
      ...conversation,
      unreadCount: 0,
    }));
  };

  const handleOpenConversation = (friend: UserFriend) => {
    if (friend.id === "cerberus-ai") {
      setActiveId("cerberus-ai");
      if (docked) setDockedView("conversation");
      return;
    }

    if (
      !conversations.some(
        (conversation) => conversation.friend.id === friend.id
      )
    ) {
      setConversations((current) => [createConversation(friend), ...current]);
    }

    handleSelect(friend.id);
    if (docked) setDockedView("conversation");
  };

  const effectiveActiveId =
    activeId ??
    (conversations.length === 0
      ? "cerberus-ai"
      : (conversations[0]?.friend.id ?? "cerberus-ai"));

  const isCerberusAgentActive = effectiveActiveId === "cerberus-ai";

  const cerberusAgentFriend: UserFriend = {
    id: "cerberus-ai",
    displayName: "Cerberus AI",
    profileImageUrl: null,
    backgroundImageUrl: null,
    currentGame: null,
    isOnline: true,
    isOfficial: true,
  };

  const activeConversation =
    conversations.find(
      (conversation) => conversation.friend.id === effectiveActiveId
    ) ?? null;

  const handleSelectWithDock = (friendId: string) => {
    handleSelect(friendId);
    if (docked) setDockedView("conversation");
  };

  const handleCloseAction = () => {
    if (docked && onClose) {
      onClose();
      return;
    }
    electron.closeChatWindow();
  };

  const handleMinimizeAction = () => {
    if (docked && onClose) {
      onClose();
      return;
    }
    electron.minimizeChatWindow();
  };

  const handlePopoutFloatingChat = () => {
    const targetFriend = isCerberusAgentActive
      ? cerberusAgentFriend
      : (activeConversation?.friend ?? initialOpenFriend ?? cerberusAgentFriend);
    void electron
      .openChatWindow?.(targetFriend)
      ?.then(() => {
        setTimeout(() => {
          void electron.setChatFloatingMode?.(true);
        }, 120);
      })
      .catch(() => {});
    onClose?.();
  };

  const showSidebar = docked ? dockedView === "list" : !isFloatingLayout;
  const showPane = docked ? dockedView === "conversation" : true;

  return (
    <div
      className={cn("chat-window", {
        "chat-window--keyboard-navigation": isKeyboardNavigating,
        "chat-window--floating": !docked && isFloatingLayout,
        "chat-window--docked": docked,
      })}
    >
      {showSidebar && (
        <div className={cn({ "chat-window__docked-sidebar-wrap": docked })}>
          {docked ? (
            <div className="chat-window__docked-topbar">
              <span className="chat-window__docked-title">
                {t("friends", { defaultValue: "Amigos" })}
              </span>
              <button
                type="button"
                className="chat-window__docked-close"
                aria-label="Fechar Amigos"
                onClick={handleCloseAction}
              >
                ×
              </button>
            </div>
          ) : null}
          <ChatSidebar
            conversations={conversations}
            activeId={effectiveActiveId}
            onSelect={handleSelectWithDock}
            friends={friends}
            onRefreshFriends={() => void refreshFriends()}
            onOpenConversation={handleOpenConversation}
            filter={filter}
            onFilterChange={setFilter}
          />
        </div>
      )}

      {showPane && (
      <section className="chat-window__pane">
        {docked ? (
          <div className="chat-window__docked-topbar">
            <button
              type="button"
              className="chat-window__docked-back"
              onClick={() => {
                if (onBackToFriends) {
                  onBackToFriends();
                  return;
                }
                setDockedView("list");
              }}
            >
              ← {t("friends", { defaultValue: "Amigos" })}
            </button>
            <button
              type="button"
              className="chat-window__docked-close"
              aria-label="Fechar Chat"
              onClick={handleCloseAction}
            >
              ×
            </button>
          </div>
        ) : null}

        <ChatConversationHeader
          friend={
            isCerberusAgentActive
              ? cerberusAgentFriend
              : (activeConversation?.friend ?? null)
          }
          isTyping={false}
          isFloatingLayout={!docked && isFloatingLayout}
          hideWindowControls={docked}
          compactActions={docked}
          onOpenGamePath={onOpenGamePath}
          onToggleFloatingLayout={
            docked ? handlePopoutFloatingChat : () => toggleFloatingLayout()
          }
          onMinimize={handleMinimizeAction}
          onCloseWindow={handleCloseAction}
        />

        {isCerberusAgentActive ? (
          <CerberusAgentChatView />
        ) : activeConversation ? (
          <ChatConversationView
            key={activeConversation.friend.id}
            conversation={activeConversation}
            imagesEnabled={
              isFeatureEnabled(Feature.ChatImages) &&
              !isStoreFriendId(activeConversation.friend.id)
            }
            sendCooldown={chat.sendCooldown}
            sendRejections={chat.sendRejections}
            onDraftChange={(draft) => {
              updateConversation(
                activeConversation.friend.id,
                (conversation) => ({
                  ...conversation,
                  draft,
                })
              );
              chat.notifyTyping(activeConversation.friend.id, draft);
            }}
            onDraftImagesChange={(update) => {
              const friendId = activeConversation.friend.id;
              if (!openIdsRef.current.has(friendId)) {
                for (const image of update([])) URL.revokeObjectURL(image.url);
                return;
              }
              updateConversation(friendId, (conversation) => ({
                ...conversation,
                draftImages: update(conversation.draftImages),
              }));
            }}
            onPreparingImagesChange={(count) => {
              const friendId = activeConversation.friend.id;
              if (count > 0) preparingImagesRef.current.set(friendId, count);
              else preparingImagesRef.current.delete(friendId);
            }}
            onReplyChange={(replyToSeq) =>
              updateConversation(
                activeConversation.friend.id,
                (conversation) => ({ ...conversation, replyToSeq })
              )
            }
            onSend={(text) => chat.send(activeConversation.friend.id, text)}
            onReact={(seq, emoji) =>
              void chat.react(activeConversation.friend.id, seq, emoji)
            }
            reactionError={
              chat.reactionError?.friendId === activeConversation.friend.id
                ? chat.reactionError.kind
                : null
            }
            onRetry={(clientNonce) =>
              chat.retry(activeConversation.friend.id, clientNonce)
            }
            onRemove={(clientNonce) =>
              chat.remove(activeConversation.friend.id, clientNonce)
            }
            onLoadOlder={() => chat.loadOlder(activeConversation.friend.id)}
            onLoadThrough={(seq) =>
              chat.loadThrough(activeConversation.friend.id, seq)
            }
            onReload={() => chat.loadLatest(activeConversation.friend.id)}
          />
        ) : null}
      </section>
      )}
    </div>
  );
}
