import { useNavigationHistoryStore } from "../../../stores";
import { HEADER_NAV_ROUTES } from "../header-nav";

export const HEADER_BACK_BUTTON_ID = "header-back-button";

export const HEADER_SEARCH_INPUT_ID = "header-search-input";

export const HEADER_DISCORD_BUTTON_ID = "header-discord-button";

export const HEADER_FRIENDS_BUTTON_ID = "header-friends-button";

export const MAX_SEARCH_LENGTH = 255;

export const VIRTUAL_KEYBOARD_DISMISS_EVENT =
  "big-picture-virtual-keyboard-dismiss";

export const VIRTUAL_KEYBOARD_KEY_FOCUS_ID_PREFIX =
  "big-picture-virtual-keyboard-key-";

export const ROOT_NAV_PATHS = new Set(
  HEADER_NAV_ROUTES.map((route) => route.suffix || "/")
);

export const useCurrentPageTitle = () => {
  const stack = useNavigationHistoryStore((s) => s.stack);
  if (stack.length >= 1) return stack[stack.length - 1].title;
  return "Home";
};

export interface HeaderProps {
  isChatOpen?: boolean;
  onToggleChat?: () => void;
  isProfileMenuOpen?: boolean;
  onProfileMenuOpenChange?: (open: boolean) => void;
}
