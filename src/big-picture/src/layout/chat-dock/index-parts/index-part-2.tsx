import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { UserFriend } from "@types";
import ChatWindow from "@renderer/pages/chat-window/chat-window";
import FriendsWindow from "@renderer/pages/friends-window/friends-window";
import { IS_DESKTOP } from "../../../constants";
import { FocusRegionContext, NavigationLayer, VerticalFocusGroup } from "../../../components";
import "../styles.scss";
import { CERBERUS_AI_FRIEND, CHAT_DOCK_LAYER_ID, CHAT_DOCK_REGION_ID, BigPictureChatDockGamepadController } from "./index-part-1";
import type { BigPictureChatDockProps } from "./index-part-1";

export function BigPictureChatDock({
  open,
  initialFriendId = null,
  onClose,
}: Readonly<BigPictureChatDockProps>) {
  const navigate = useNavigate();
  const basePath = IS_DESKTOP ? "/big-picture" : "";
  const dockRef = useRef<HTMLElement | null>(null);
  const [activeFriend, setActiveFriend] = useState<UserFriend | null>(() =>
    initialFriendId === "cerberus-ai" ? CERBERUS_AI_FRIEND : null
  );

  // Chat dock is a side-by-side flex column (not an overlay over contentRef),
  // so it must NOT hide the active browser WebContentsView — ResizeObserver
  // automatically adjusts the browser bounds beside the dock.

  useEffect(() => {
    if (!open) {
      setActiveFriend(null);
      return;
    }
    if (initialFriendId === "cerberus-ai") {
      setActiveFriend(CERBERUS_AI_FRIEND);
    } else if (!initialFriendId) {
      setActiveFriend(null);
    }
  }, [initialFriendId, open]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      if (activeFriend) {
        setActiveFriend(null);
      } else {
        onClose();
      }
    };

    globalThis.window.addEventListener("keydown", handleKeyDown);
    return () => {
      globalThis.window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeFriend, open, onClose]);

  if (!open) return null;

  return (
    <FocusRegionContext.Provider value={null}>
      <NavigationLayer
        layerId={CHAT_DOCK_LAYER_ID}
        rootRegionId={CHAT_DOCK_REGION_ID}
      >
        <BigPictureChatDockGamepadController
          dockRef={dockRef}
          activeFriend={activeFriend}
          onBackToFriends={() => setActiveFriend(null)}
          onClose={onClose}
        />
        <VerticalFocusGroup regionId={CHAT_DOCK_REGION_ID} asChild>
          <div className="bp-chat-dock__root">
            <div
              className="bp-chat-dock__backdrop"
              aria-hidden="true"
              onClick={onClose}
            />
            <aside
              ref={dockRef}
              className="bp-chat-dock"
              aria-label="Amigos e Chat"
            >
              {activeFriend ? (
                <ChatWindow
                  docked
                  initialOpenFriend={activeFriend}
                  onClose={onClose}
                  onBackToFriends={() => setActiveFriend(null)}
                  onOpenGamePath={(gamePath) => {
                    const normalized = gamePath.startsWith("/big-picture")
                      ? gamePath
                      : `${basePath}${gamePath.startsWith("/") ? gamePath : `/${gamePath}`}`;
                    navigate(normalized);
                  }}
                />
              ) : (
                <FriendsWindow
                  docked
                  onClose={onClose}
                  onOpenFriendChat={(friend) => setActiveFriend(friend)}
                />
              )}
            </aside>
          </div>
        </VerticalFocusGroup>
      </NavigationLayer>
    </FocusRegionContext.Provider>
  );
}
