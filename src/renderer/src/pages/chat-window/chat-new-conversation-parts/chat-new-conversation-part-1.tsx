import { useCallback, useEffect, useState } from "react";
import cn from "classnames";
import type { UserFriend } from "@types";
import { BACKGROUND_IMAGE_SIZES } from "@renderer/pages/friends-window/friends-window-layout";
import { ChatFriendAvatar, ChatFriendStatus } from "../chat-friend-status";

export const MAX_STAGGERED_OPTIONS = 8;

export const SETTLE_MS = 400;

export const highlightMatch = (name: string, query: string) => {
  const start = query ? name.toLocaleLowerCase().indexOf(query) : -1;
  if (start === -1) return name;

  const end = start + query.length;

  return (
    <>
      {name.slice(0, start)}
      <mark className="chat-window__picker-match">
        {name.slice(start, end)}
      </mark>
      {name.slice(end)}
    </>
  );
};

export const PICKER_BANNER_IMAGE_OPTIONS = {
  ...BACKGROUND_IMAGE_SIZES.friend,
  preserveAnimation: true,
};

export function usePickerBanner(imageUrl: string | null | undefined) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!element || !imageUrl || isVisible) return;

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setIsVisible(true);
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, [element, imageUrl, isVisible]);

  useEffect(() => {
    if (!isVisible || !imageUrl) {
      setBannerUrl(null);
      return;
    }

    if (typeof globalThis.electron.getProcessedImage !== "function") {
      setBannerUrl(imageUrl);
      return;
    }

    let cancelled = false;
    globalThis.electron
      .getProcessedImage(imageUrl, PICKER_BANNER_IMAGE_OPTIONS)
      .then((processedUrl) => {
        if (!cancelled) setBannerUrl(processedUrl ?? imageUrl);
      })
      .catch(() => {
        if (!cancelled) setBannerUrl(imageUrl);
      });

    return () => {
      cancelled = true;
    };
  }, [imageUrl, isVisible]);

  return { observe: setElement, bannerUrl };
}

export interface ChatPickerOptionProps {
  friend: UserFriend;
  index: number;
  isActive: boolean;
  isOpen: boolean;
  query: string;
  openLabel: string;
  optionRefs: React.MutableRefObject<(HTMLButtonElement | null)[]>;
  onHover: (index: number) => void;
  onPick: (friend: UserFriend) => void;
}

export function ChatPickerOption({
  friend,
  index,
  isActive,
  isOpen,
  query,
  openLabel,
  optionRefs,
  onHover,
  onPick,
}: Readonly<ChatPickerOptionProps>) {
  const { observe, bannerUrl } = usePickerBanner(friend.backgroundImageUrl);
  const setButton = useCallback(
    (element: HTMLButtonElement | null) => {
      optionRefs.current[index] = element;
      observe(element);
    },
    [index, observe, optionRefs]
  );

  return (
    <button
      ref={setButton}
      type="button"
      role="option"
      aria-selected={isActive}
      className={cn("chat-window__picker-option", {
        "chat-window__picker-option--banner": bannerUrl,
        "chat-window__picker-option--active": isActive,
      })}
      style={
        {
          "--chat-picker-option-index": Math.min(index, MAX_STAGGERED_OPTIONS),
        } as React.CSSProperties
      }
      onPointerMove={() => onHover(index)}
      onClick={() => onPick(friend)}
    >
      {bannerUrl && (
        <img
          className="chat-window__picker-banner"
          src={bannerUrl}
          alt=""
          decoding="async"
        />
      )}
      <ChatFriendAvatar friend={friend} size={32} />
      <span className="chat-window__picker-details">
        <span className="chat-window__picker-name">
          {highlightMatch(friend.displayName, query)}
        </span>
        <ChatFriendStatus friend={friend} />
      </span>
      {isOpen && <span className="chat-window__picker-open">{openLabel}</span>}
    </button>
  );
}

export interface ChatNewConversationPanelProps {
  friends: UserFriend[];
  openFriendIds: Set<string>;
  onPick: (friend: UserFriend) => void;
  /** Back to the conversation list without picking anyone. */
  onClose: () => void;
}
