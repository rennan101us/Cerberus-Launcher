import {
  GearIcon,
  PowerIcon,
  TerminalWindowIcon,
  UserIcon,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  FocusItem,
  FocusRegionContext,
  NavigationLayer,
  VerticalFocusGroup,
} from "../../components";
import { IS_DESKTOP } from "../../constants";
import { useNavigationScreenActions, useUserAvatar } from "../../hooks";
import { useBrowserOverlayGuard } from "../../stores/browser-overlay-guard.store";
import type { FocusOverrides } from "../../services";
import { BigPictureProfileSwitcherModal } from "../../components/modals/profile-switcher/profile-switcher-modal";
import { PowerMenu } from "../sidebar/power-menu";

export const HEADER_AVATAR_BUTTON_ID = "header-avatar-button";
const AVATAR_MENU_LAYER_ID = "big-picture-header-avatar-menu-layer";
const AVATAR_MENU_REGION_ID = "big-picture-header-avatar-menu-region";
const AVATAR_MENU_SETTINGS_ID = "header-avatar-menu-settings";
const AVATAR_MENU_LOGS_ID = "header-avatar-menu-logs";
const AVATAR_MENU_POWER_ID = "header-avatar-menu-power";

export interface HeaderAvatarMenuProps {
  navigationOverrides?: FocusOverrides;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function AvatarMenuPopover({
  onClose,
  onNavigateProfile,
  onNavigateSettings,
  onNavigateLogs,
  onOpenPower,
}: Readonly<{
  onClose: () => void;
  onNavigateProfile: () => void;
  onNavigateSettings: () => void;
  onNavigateLogs: () => void;
  onOpenPower: () => void;
}>) {
  const { t } = useTranslation();

  useNavigationScreenActions({
    press: {
      b: onClose,
    },
  });

  return (
    <FocusRegionContext.Provider value={null}>
      <NavigationLayer
        layerId={AVATAR_MENU_LAYER_ID}
        rootRegionId={AVATAR_MENU_REGION_ID}
        initialFocusId="header-avatar-menu-profile"
      >
        <VerticalFocusGroup regionId={AVATAR_MENU_REGION_ID} asChild>
          <div
            className="header__avatar-popover"
            role="menu"
            aria-label={t("User menu", { defaultValue: "Menu do usuário" })}
          >
            <FocusItem
              id="header-avatar-menu-profile"
              actions={{ primary: onNavigateProfile }}
              asChild
            >
              <button
                type="button"
                role="menuitem"
                className="header__avatar-menu-item"
                onClick={onNavigateProfile}
              >
                <UserIcon size={18} />
                <span>{t("Profile", { defaultValue: "Perfil" })}</span>
              </button>
            </FocusItem>

            <FocusItem
              id={AVATAR_MENU_SETTINGS_ID}
              actions={{ primary: onNavigateSettings }}
              asChild
            >
              <button
                type="button"
                role="menuitem"
                className="header__avatar-menu-item"
                onClick={onNavigateSettings}
              >
                <GearIcon size={18} />
                <span>{t("Settings", { defaultValue: "Configurações" })}</span>
              </button>
            </FocusItem>

            <FocusItem
              id={AVATAR_MENU_LOGS_ID}
              actions={{ primary: onNavigateLogs }}
              asChild
            >
              <button
                type="button"
                role="menuitem"
                className="header__avatar-menu-item"
                onClick={onNavigateLogs}
              >
                <TerminalWindowIcon size={18} />
                <span>{t("Logs", { defaultValue: "Logs" })}</span>
              </button>
            </FocusItem>

            <div className="header__avatar-menu-divider" role="separator" />

            <FocusItem
              id={AVATAR_MENU_POWER_ID}
              actions={{ primary: onOpenPower }}
              asChild
            >
              <button
                type="button"
                role="menuitem"
                className="header__avatar-menu-item header__avatar-menu-item--danger"
                onClick={onOpenPower}
              >
                <PowerIcon size={18} />
                <span>{t("Power", { defaultValue: "Energia" })}</span>
              </button>
            </FocusItem>
          </div>
        </VerticalFocusGroup>
      </NavigationLayer>
    </FocusRegionContext.Provider>
  );
}

export function HeaderAvatarMenu({
  navigationOverrides,
  isOpen: controlledOpen,
  onOpenChange,
}: Readonly<HeaderAvatarMenuProps>) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { avatarUrl } = useUserAvatar();
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen ?? internalOpen;
  const setIsOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === "function" ? next(isOpen) : next;
      if (controlledOpen === undefined) {
        setInternalOpen(resolved);
      }
      onOpenChange?.(resolved);
    },
    [controlledOpen, isOpen, onOpenChange]
  );
  const [powerMenuVisible, setPowerMenuVisible] = useState(false);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  useBrowserOverlayGuard(isOpen || powerMenuVisible, "header-avatar-menu");
  const wrapperRef = useRef<HTMLDivElement>(null);
  const basePath = IS_DESKTOP ? "/big-picture" : "";

  const closeMenu = useCallback(() => setIsOpen(false), [setIsOpen]);
  const toggleMenu = useCallback(() => setIsOpen((prev) => !prev), [setIsOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={wrapperRef} className="header__avatar-wrapper">
      <FocusItem
        id={HEADER_AVATAR_BUTTON_ID}
        actions={{ primary: toggleMenu }}
        navigationOverrides={navigationOverrides}
        asChild
      >
        <button
          type="button"
          className="header__avatar-button"
          aria-label={t("User menu", { defaultValue: "Menu do usuário" })}
          aria-haspopup="menu"
          aria-expanded={isOpen}
          data-open={isOpen || undefined}
          onClick={toggleMenu}
        >
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt=""
              className="header__avatar-image"
              draggable={false}
            />
          ) : (
            <UserIcon size={18} weight="bold" />
          )}
        </button>
      </FocusItem>

      {isOpen ? (
        <AvatarMenuPopover
          onClose={closeMenu}
          onNavigateProfile={() => {
            closeMenu();
            setProfileModalVisible(true);
          }}
          onNavigateSettings={() => {
            closeMenu();
            navigate(`${basePath}/settings`);
          }}
          onNavigateLogs={() => {
            closeMenu();
            navigate(`${basePath}/logs`);
          }}
          onOpenPower={() => {
            closeMenu();
            setPowerMenuVisible(true);
          }}
        />
      ) : null}

      <BigPictureProfileSwitcherModal
        visible={profileModalVisible}
        onClose={() => setProfileModalVisible(false)}
        fallbackAvatarUrl={avatarUrl}
      />

      {powerMenuVisible ? (
        <PowerMenu
          visible
          onClose={() => setPowerMenuVisible(false)}
        />
      ) : null}
    </div>
  );
}
