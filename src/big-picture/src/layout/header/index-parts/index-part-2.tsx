import {
  ArrowLeftIcon,
  MagnifyingGlassIcon,
  UsersIcon,
} from "@phosphor-icons/react";
import cn from "classnames";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  FocusItem,
  HorizontalFocusGroup,
  Typography,
} from "../../../components";
import { IS_DESKTOP } from "../../../constants";
import { useNavigationScreenActions } from "../../../hooks";
import type { FocusOverrides } from "../../../services";
import {
  useInputModeStore,
  useNavigationStore,
  useVirtualKeyboardStore,
} from "../../../stores";
import {
  BIG_PICTURE_HEADER_REGION_ID,
  BIG_PICTURE_SIDEBAR_ITEM_IDS,
  normalizeBigPicturePathname,
} from "../../navigation";
import {
  HEADER_AVATAR_BUTTON_ID,
  HeaderAvatarMenu,
} from "../header-avatar-menu";
import { HEADER_NAV_ROUTES, HeaderNav } from "../header-nav";
import "../styles.scss";
import {
  useCurrentPageTitle,
  ROOT_NAV_PATHS,
  HEADER_SEARCH_INPUT_ID,
  HEADER_DISCORD_BUTTON_ID,
  HEADER_FRIENDS_BUTTON_ID,
  MAX_SEARCH_LENGTH,
  VIRTUAL_KEYBOARD_KEY_FOCUS_ID_PREFIX,
  VIRTUAL_KEYBOARD_DISMISS_EVENT,
  HEADER_BACK_BUTTON_ID,
} from "./index-part-1";
import type { HeaderProps } from "./index-part-1";
import {
  DiscordCommunityModal,
  DiscordIcon,
} from "../discord-community-modal";

export function Header({
  isChatOpen = false,
  onToggleChat,
  isProfileMenuOpen,
  onProfileMenuOpenChange,
}: Readonly<HeaderProps>) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { t } = useTranslation("big_picture");
  const [searchParams, setSearchParams] = useSearchParams();
  const pageTitle = useCurrentPageTitle();
  const normalizedPathname = normalizeBigPicturePathname(pathname);
  const isRootTab = ROOT_NAV_PATHS.has(normalizedPathname);
  const isOnCataloguePage = normalizedPathname === "/catalogue";
  const catalogueSearchValue = searchParams.get("title") ?? "";
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSearchInputFocused, setIsSearchInputFocused] = useState(false);
  const [isDiscordModalOpen, setIsDiscordModalOpen] = useState(false);
  const [searchValue, setSearchValue] = useState(() =>
    isOnCataloguePage ? catalogueSearchValue : ""
  );
  const currentFocusId = useNavigationStore((state) => state.currentFocusId);
  const inputMode = useInputModeStore((state) => state.mode);
  const isGamepadMode = inputMode === "gamepad";
  const virtualKeyboardTarget = useVirtualKeyboardStore(
    (state) => state.target
  );
  const closeVirtualKeyboard = useVirtualKeyboardStore(
    (state) => state.closeKeyboard
  );
  const isSearchFocused = currentFocusId === HEADER_SEARCH_INPUT_ID;
  const canAutoOpenSearchRef = useRef(
    currentFocusId !== null && currentFocusId !== HEADER_SEARCH_INPUT_ID
  );
  const isSearchDismissedWhileFocusedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLFormElement>(null);
  const isSearchVirtualKeyboardTarget =
    virtualKeyboardTarget !== null &&
    virtualKeyboardTarget === inputRef.current;

  const lastNavItemId =
    BIG_PICTURE_SIDEBAR_ITEM_IDS[
      HEADER_NAV_ROUTES[HEADER_NAV_ROUTES.length - 1]!.key
    ];
  const firstNavItemId =
    BIG_PICTURE_SIDEBAR_ITEM_IDS[HEADER_NAV_ROUTES[0]!.key];

  const backNavigationOverrides: FocusOverrides = {
    right: { type: "item", itemId: firstNavItemId },
  };
  const searchNavigationOverrides: FocusOverrides = {
    left: { type: "item", itemId: lastNavItemId },
    right: { type: "item", itemId: HEADER_DISCORD_BUTTON_ID },
  };
  const discordNavigationOverrides: FocusOverrides = {
    left: { type: "item", itemId: HEADER_SEARCH_INPUT_ID },
    right: { type: "item", itemId: HEADER_FRIENDS_BUTTON_ID },
  };
  const friendsNavigationOverrides: FocusOverrides = {
    left: { type: "item", itemId: HEADER_DISCORD_BUTTON_ID },
    right: { type: "item", itemId: HEADER_AVATAR_BUTTON_ID },
  };
  const avatarNavigationOverrides: FocusOverrides = {
    left: { type: "item", itemId: HEADER_FRIENDS_BUTTON_ID },
    right: { type: "block" },
  };

  const openSearch = useCallback(() => {
    isSearchDismissedWhileFocusedRef.current = false;
    setIsSearchOpen(true);
    inputRef.current?.focus();
    globalThis.window.requestAnimationFrame(() => {
      if (inputRef.current && useInputModeStore.getState().mode === "gamepad") {
        useVirtualKeyboardStore.getState().openKeyboard?.(inputRef.current);
      }
    });
  }, []);

  const closeSearch = useCallback(() => {
    setIsSearchOpen(false);
    inputRef.current?.blur();
  }, []);

  const dismissSearch = useCallback(
    ({ closeKeyboard = false }: { closeKeyboard?: boolean } = {}) => {
      if (closeKeyboard && isSearchVirtualKeyboardTarget) {
        closeVirtualKeyboard?.({ restoreFocus: false });
      }
      isSearchDismissedWhileFocusedRef.current = true;
      closeSearch();
    },
    [closeSearch, closeVirtualKeyboard, isSearchVirtualKeyboardTarget]
  );

  const closeSearchKeepingFocus = useCallback(() => {
    dismissSearch({ closeKeyboard: true });
    globalThis.window.requestAnimationFrame(() => {
      searchTriggerRef.current?.focus({ preventScroll: true });
    });
  }, [dismissSearch]);

  const updateCatalogueTitle = useCallback(
    (value: string) => {
      setSearchParams(
        (currentSearchParams) => {
          const nextSearchParams = new URLSearchParams(currentSearchParams);
          if (value.trim()) {
            nextSearchParams.set("title", value);
          } else {
            nextSearchParams.delete("title");
          }
          return nextSearchParams;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const handleSearchChange = (value: string) => {
    const nextValue = value.slice(0, MAX_SEARCH_LENGTH);
    setSearchValue(nextValue);

    const restoreInputFocus = () => {
      globalThis.window.requestAnimationFrame(() => {
        if (
          inputRef.current &&
          globalThis.document.activeElement !== inputRef.current
        ) {
          inputRef.current.focus({ preventScroll: true });
        }
      });
    };

    if (isOnCataloguePage) {
      updateCatalogueTitle(nextValue);
      restoreInputFocus();
      return;
    }

    if (nextValue.trim()) {
      const nextSearchParams = new URLSearchParams({ title: nextValue });
      const basePath = IS_DESKTOP ? "/big-picture" : "";
      navigate(`${basePath}/catalogue?${nextSearchParams.toString()}`);
      restoreInputFocus();
    }
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isOnCataloguePage) {
      dismissSearch();
      return;
    }
    if (!searchValue.trim()) return;
    const nextSearchParams = new URLSearchParams({ title: searchValue });
    const basePath = IS_DESKTOP ? "/big-picture" : "";
    dismissSearch();
    navigate(`${basePath}/catalogue?${nextSearchParams.toString()}`);
  };

  useEffect(() => {
    if (isSearchOpen) {
      inputRef.current?.focus();
    }
  }, [isSearchOpen]);

  useEffect(() => {
    const isInputHoldingDomFocus =
      isSearchInputFocused ||
      globalThis.document.activeElement === inputRef.current;

    if (
      !isSearchFocused &&
      !isSearchVirtualKeyboardTarget &&
      !isInputHoldingDomFocus
    ) {
      if (currentFocusId !== null) {
        canAutoOpenSearchRef.current = true;
      }
      const isFocusStillInsideVirtualKeyboard =
        currentFocusId?.startsWith(VIRTUAL_KEYBOARD_KEY_FOCUS_ID_PREFIX) ??
        false;
      if (currentFocusId !== null && !isFocusStillInsideVirtualKeyboard) {
        isSearchDismissedWhileFocusedRef.current = false;
      }
      if (isSearchOpen) {
        setIsSearchOpen(false);
        inputRef.current?.blur();
      }
      return;
    }

    if (isSearchVirtualKeyboardTarget) return;

    if (
      canAutoOpenSearchRef.current &&
      !isSearchOpen &&
      !isSearchDismissedWhileFocusedRef.current
    ) {
      openSearch();
    }
  }, [
    currentFocusId,
    isSearchFocused,
    isSearchInputFocused,
    isSearchOpen,
    isSearchVirtualKeyboardTarget,
    openSearch,
  ]);

  useEffect(() => {
    if (isOnCataloguePage) {
      setSearchValue(catalogueSearchValue);
    }
  }, [catalogueSearchValue, isOnCataloguePage]);

  useEffect(() => {
    const handleOpenHeaderSearch = () => {
      openSearch();
    };

    globalThis.window.addEventListener(
      "bp-open-header-search",
      handleOpenHeaderSearch
    );
    return () => {
      globalThis.window.removeEventListener(
        "bp-open-header-search",
        handleOpenHeaderSearch
      );
    };
  }, [openSearch]);

  useEffect(() => {
    const handleVirtualKeyboardDismiss = (event: Event) => {
      if (!(event instanceof CustomEvent)) return;
      if (event.detail?.target !== inputRef.current) return;
      isSearchDismissedWhileFocusedRef.current = true;
      closeSearch();
    };

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const isVirtualKeyboardClick = Boolean(
        target?.closest(".virtual-keyboard")
      );
      if (isVirtualKeyboardClick && isSearchVirtualKeyboardTarget) return;
      if (isSearchOpen && !searchRef.current?.contains(e.target as Node)) {
        dismissSearch({ closeKeyboard: true });
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isSearchOpen) {
        closeSearchKeepingFocus();
      }
    };

    globalThis.window.addEventListener(
      VIRTUAL_KEYBOARD_DISMISS_EVENT,
      handleVirtualKeyboardDismiss
    );
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);

    return () => {
      globalThis.window.removeEventListener(
        VIRTUAL_KEYBOARD_DISMISS_EVENT,
        handleVirtualKeyboardDismiss
      );
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [
    closeSearch,
    closeSearchKeepingFocus,
    dismissSearch,
    isSearchOpen,
    isSearchVirtualKeyboardTarget,
  ]);

  useNavigationScreenActions(
    isSearchOpen
      ? {
          press: {
            b: closeSearchKeepingFocus,
          },
        }
      : {}
  );

  useEffect(() => {
    const handleOpenHeaderSearch = () => {
      openSearch();
    };
    globalThis.window.addEventListener(
      "cerberus:open-header-search",
      handleOpenHeaderSearch
    );
    return () => {
      globalThis.window.removeEventListener(
        "cerberus:open-header-search",
        handleOpenHeaderSearch
      );
    };
  }, [openSearch]);

  const isMacOS =
    IS_DESKTOP && globalThis.window.electron?.platform === "darwin";

  return (
    <div className={cn("header", { "header--darwin": isMacOS })}>
      <HorizontalFocusGroup regionId={BIG_PICTURE_HEADER_REGION_ID} asChild>
        <header className="header__container">
          <div className="header__left">
            {!isRootTab || normalizedPathname === "/music" ? (
              <FocusItem
                id={HEADER_BACK_BUTTON_ID}
                navigationOverrides={backNavigationOverrides}
                asChild
              >
                <button
                  type="button"
                  className="header__action"
                  onClick={() => {
                    if (normalizedPathname === "/music") {
                      const ev = new CustomEvent("cerberus:music-back", {
                        cancelable: true,
                      });
                      const cancelled = !window.dispatchEvent(ev);
                      if (cancelled) return;
                    }
                    navigate(-1);
                  }}
                >
                  <ArrowLeftIcon size={20} weight="bold" />
                  <Typography variant="label" className="header__title">
                    {normalizedPathname === "/music" ? "Voltar" : pageTitle}
                  </Typography>
                </button>
              </FocusItem>
            ) : null}
          </div>

          <HeaderNav
            leftNeighborId={
              isRootTab && normalizedPathname !== "/music"
                ? undefined
                : HEADER_BACK_BUTTON_ID
            }
            rightNeighborId={HEADER_SEARCH_INPUT_ID}
          />

          <div className="header__right">
            <form
              ref={searchRef}
              role="search"
              className={cn("header__search", {
                "header__search--open": isSearchOpen,
              })}
              onSubmit={handleSearchSubmit}
            >
              <MagnifyingGlassIcon
                size={20}
                className="header__search-icon"
                aria-hidden="true"
              />

              {isGamepadMode ? (
                <button
                  ref={searchTriggerRef}
                  type="button"
                  aria-label={t("Search catalogue", {
                    defaultValue: "Search catalogue",
                  })}
                  className="header__search-trigger"
                  onClick={openSearch}
                />
              ) : (
                <FocusItem
                  id={HEADER_SEARCH_INPUT_ID}
                  actions={{ primary: openSearch }}
                  navigationOverrides={searchNavigationOverrides}
                  asChild
                >
                  <button
                    ref={searchTriggerRef}
                    type="button"
                    aria-label={t("Search catalogue", {
                      defaultValue: "Search catalogue",
                    })}
                    className="header__search-trigger"
                    onClick={openSearch}
                  />
                </FocusItem>
              )}

              <input
                ref={inputRef}
                type="text"
                className="header__search-input typography typography--body"
                spellCheck={false}
                autoComplete="off"
                maxLength={MAX_SEARCH_LENGTH}
                tabIndex={isSearchOpen ? 0 : -1}
                placeholder={t("Search catalogue...", {
                  defaultValue: "Search catalogue...",
                })}
                value={searchValue}
                onChange={(event) => handleSearchChange(event.target.value)}
                onFocus={() => setIsSearchInputFocused(true)}
                onBlur={() => setIsSearchInputFocused(false)}
              />
            </form>

            <FocusItem
              id={HEADER_DISCORD_BUTTON_ID}
              actions={{ primary: () => setIsDiscordModalOpen(true) }}
              navigationOverrides={discordNavigationOverrides}
              asChild
            >
              <button
                type="button"
                className={cn("header__icon-button", {
                  "header__icon-button--active": isDiscordModalOpen,
                })}
                aria-label={t("Discord", { defaultValue: "Discord" })}
                aria-pressed={isDiscordModalOpen}
                title={t("Discord", { defaultValue: 'Discord — "The Gates"' })}
                onClick={() => setIsDiscordModalOpen(true)}
              >
                <DiscordIcon size={20} />
              </button>
            </FocusItem>

            <FocusItem
              id={HEADER_FRIENDS_BUTTON_ID}
              actions={{ primary: () => onToggleChat?.() }}
              navigationOverrides={friendsNavigationOverrides}
              asChild
            >
              <button
                type="button"
                className={cn("header__icon-button", {
                  "header__icon-button--active": isChatOpen,
                })}
                aria-label={t("Friends", { defaultValue: "Amigos" })}
                aria-pressed={isChatOpen}
                title={t("Friends", { defaultValue: "Amigos e Chat" })}
                onClick={() => onToggleChat?.()}
              >
                <UsersIcon size={20} weight={isChatOpen ? "fill" : "regular"} />
              </button>
            </FocusItem>

            <HeaderAvatarMenu
              navigationOverrides={avatarNavigationOverrides}
              isOpen={isProfileMenuOpen}
              onOpenChange={onProfileMenuOpenChange}
            />
          </div>
        </header>
      </HorizontalFocusGroup>
      <DiscordCommunityModal
        visible={isDiscordModalOpen}
        onClose={() => setIsDiscordModalOpen(false)}
      />
    </div>
  );
}
