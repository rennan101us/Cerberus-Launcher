import { type RefObject } from "react";
import { ClockIcon, GlobeIcon, HeartIcon, LightBulbIcon, SmileyIcon, SquirrelIcon, TrophyIcon, type Icon } from "@primer/octicons-react";
import { DEFAULT_RECENT_EMOJI, EMOJI_CATEGORIES, QUICK_REACTIONS, addRecentEmoji, type EmojiCategoryId } from "../chat-emoji";

export const RECENT_EMOJI_STORAGE_KEY = "chat-window:recent-emoji";

export const RECENT_REACTIONS_STORAGE_KEY = "chat-window:recent-reactions";

export const GRID_COLUMNS = 8;

export const CATEGORY_ICONS: Record<EmojiCategoryId, Icon> = {
  recent: ClockIcon,
  people: SmileyIcon,
  nature: SquirrelIcon,
  activity: TrophyIcon,
  travel: GlobeIcon,
  objects: LightBulbIcon,
  symbols: HeartIcon,
};

export const CATEGORY_IDS: EmojiCategoryId[] = [
  "recent",
  ...EMOJI_CATEGORIES.map((category) => category.id),
];

export const loadEmojiList = (key: string, defaults: string[]): string[] => {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? "null") as unknown;
    if (
      Array.isArray(stored) &&
      stored.length > 0 &&
      stored.every((emoji) => typeof emoji === "string")
    ) {
      return stored;
    }
  } catch {
    // Unreadable storage falls back to the defaults.
  }
  return defaults;
};

export const saveEmojiList = (key: string, list: string[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Recents are a convenience; picking still works without them.
  }
};

export const loadRecentEmoji = () =>
  loadEmojiList(RECENT_EMOJI_STORAGE_KEY, DEFAULT_RECENT_EMOJI);

export const loadQuickReactions = () =>
  loadEmojiList(RECENT_REACTIONS_STORAGE_KEY, QUICK_REACTIONS);

export const rememberEmoji = (emoji: string) =>
  saveEmojiList(
    RECENT_EMOJI_STORAGE_KEY,
    addRecentEmoji(loadRecentEmoji(), emoji)
  );

export const rememberReaction = (emoji: string) =>
  saveEmojiList(
    RECENT_REACTIONS_STORAGE_KEY,
    addRecentEmoji(loadQuickReactions(), emoji, QUICK_REACTIONS.length)
  );

export interface ChatEmojiPickerProps {
  label: string;
  className?: string;
  /** The emoji already chosen, marked in the grid. */
  selected?: string | null;
  /** Clicks here don't dismiss the picker, so its toggle button can close it. */
  anchorRef?: RefObject<HTMLElement | null>;
  onPick: (emoji: string) => void;
  onClose: () => void;
}
