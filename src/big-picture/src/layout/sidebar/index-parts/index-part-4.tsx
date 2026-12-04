import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { FocusItem, UserProfile } from "../../../components";
import { BigPictureProfileSwitcherModal } from "../../../components/modals/profile-switcher/profile-switcher-modal";
import { useUserAvatar, useUserPreferences } from "../../../hooks";
import { getGameHorizontalImageSource, getItemFocusTarget } from "../../../helpers";
import type { LibraryGame } from "@types";
import type { FocusOverrides } from "../../../services";
import { BIG_PICTURE_SIDEBAR_ITEM_IDS, BIG_PICTURE_SIDEBAR_NOTIFICATIONS_ID, BIG_PICTURE_SIDEBAR_PROFILE_ID, getBigPictureContentSidebarReturnTargetFromPathname } from "../../navigation";
import { SidebarNotificationsDropdown } from "../notifications-dropdown";
import cerberusNeutralIdleUrl from "@renderer/assets/Cerberus_Neutral_Idle_Motion.svg?url";
import cerberusAttentionIdleUrl from "@renderer/assets/Cerberus_Attention_Idle.svg?url";
import cerberusDrawerWordmarkUrl from "@renderer/assets/Cerberus_Drawer_Wordmark.svg?url";
import type { SidebarRunningGamesById } from "./index-part-2";

export interface SidebarProfileProps {
  library: LibraryGame[];
  runningGamesById: SidebarRunningGamesById;
  notificationsOpen: boolean;
  notificationsFocusable: boolean;
  onNotificationsOpenChange: (isOpen: boolean) => void;
  onNotificationsRestoringFocusChange: (isRestoring: boolean) => void;
}

export function SidebarProfile({
  library,
  runningGamesById,
  notificationsOpen,
  notificationsFocusable,
  onNotificationsOpenChange,
  onNotificationsRestoringFocusChange,
}: Readonly<SidebarProfileProps>) {
  const { pathname } = useLocation();
  const userPreferences = useUserPreferences();
  const [systemUsername, setSystemUsername] = useState("");

  useEffect(() => {
    globalThis.window.electron
      .getSystemUsername?.()
      .then((username) => {
        if (username) setSystemUsername(username);
      })
      .catch(() => {});
  }, []);

  const effectivePlayerName =
    userPreferences?.playerName?.trim() || systemUsername || "Jogador";
  const notificationsButtonRef = useRef<HTMLButtonElement>(null);
  const [notificationCount, setNotificationCount] = useState(0);
  const contentEntryTarget =
    getBigPictureContentSidebarReturnTargetFromPathname(pathname);
  const runningGameBackgroundImageUrl = useMemo(() => {
    const runningGameIds = Object.keys(runningGamesById);
    const runningGame = library.find((game) =>
      runningGameIds.includes(game.id)
    );

    if (!runningGame) return null;

    return getGameHorizontalImageSource(runningGame) || null;
  }, [library, runningGamesById]);

  const toggleNotifications = useCallback(() => {
    onNotificationsOpenChange(!notificationsOpen);
  }, [notificationsOpen, onNotificationsOpenChange]);

  const closeNotifications = useCallback(() => {
    onNotificationsOpenChange(false);
  }, [onNotificationsOpenChange]);
  const [profileSwitcherOpen, setProfileSwitcherOpen] = useState(false);
  const handleProfileClick = useCallback(() => {
    setProfileSwitcherOpen(true);
  }, []);

  const profileFocusNavigationOverrides: FocusOverrides = {
    up: {
      type: "block",
    },
    ...(notificationsFocusable
      ? {
          right: getItemFocusTarget(BIG_PICTURE_SIDEBAR_NOTIFICATIONS_ID),
        }
      : {}),
    down: getItemFocusTarget(BIG_PICTURE_SIDEBAR_ITEM_IDS.home),
  };
  const notificationsFocusNavigationOverrides: FocusOverrides = {
    up: {
      type: "block",
    },
    left: getItemFocusTarget(BIG_PICTURE_SIDEBAR_PROFILE_ID),
    right: contentEntryTarget,
    down: getItemFocusTarget(BIG_PICTURE_SIDEBAR_ITEM_IDS.home),
  };

  const { avatarUrl } = useUserAvatar();

  return (
    <>
      <div
        className="bp-sidebar-cerberus"
        style={{
          display: "flex",
          justifyContent: "center",
          padding: "12px 12px 4px",
        }}
      >
        <FocusItem
          id={BIG_PICTURE_SIDEBAR_NOTIFICATIONS_ID}
          actions={{ primary: toggleNotifications }}
          navigationOverrides={notificationsFocusNavigationOverrides}
          asChild
        >
          <button
            ref={notificationsButtonRef}
            type="button"
            onClick={toggleNotifications}
            aria-label="Cerberus Central de Notificações"
            style={{
              position: "relative",
              width: notificationsFocusable ? 148 : 44,
              height: notificationsFocusable ? 186 : 44,
              background: "transparent",
              border: "none",
              padding: 0,
              cursor: "pointer",
              borderRadius: 12,
              overflow: "visible",
              transition: "width 0.18s ease, height 0.18s ease",
            }}
          >
            <img
              src={
                notificationCount > 0
                  ? cerberusAttentionIdleUrl
                  : cerberusNeutralIdleUrl
              }
              alt="Cerberus"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                display: "block",
              }}
              draggable={false}
            />
            {notificationsFocusable ? (
              <img
                src={cerberusDrawerWordmarkUrl}
                alt="Cerberus"
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  pointerEvents: "none",
                }}
                draggable={false}
              />
            ) : null}
            {notificationCount > 0 ? (
              <span
                style={{
                  position: "absolute",
                  top: 2,
                  right: 2,
                  minWidth: 20,
                  height: 20,
                  padding: "0 6px",
                  borderRadius: 999,
                  background: "var(--tertiary)",
                  color: "#fff",
                  fontSize: 11,
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {notificationCount}
              </span>
            ) : null}
          </button>
        </FocusItem>
      </div>

      <div className="sidebar-profile">
        <UserProfile
          image={avatarUrl}
          backgroundImageUrl={runningGameBackgroundImageUrl}
          name={effectivePlayerName}
          friendCode=""
          profileFocusId={BIG_PICTURE_SIDEBAR_PROFILE_ID}
          notificationsFocusable={false}
          profileFocusNavigationOverrides={profileFocusNavigationOverrides}
          notificationCount={0}
          onProfileClick={handleProfileClick}
        />
      </div>

      <SidebarNotificationsDropdown
        anchorRef={notificationsButtonRef}
        visible={notificationsOpen}
        onClose={closeNotifications}
        onRestoringFocusChange={onNotificationsRestoringFocusChange}
        onUnreadCountChange={setNotificationCount}
        restoreFocusId={BIG_PICTURE_SIDEBAR_NOTIFICATIONS_ID}
      />

      <BigPictureProfileSwitcherModal
        visible={profileSwitcherOpen}
        onClose={() => setProfileSwitcherOpen(false)}
        fallbackAvatarUrl={avatarUrl}
      />
    </>
  );
}
