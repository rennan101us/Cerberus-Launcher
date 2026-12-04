import { BookOpenIcon, DownloadSimpleIcon, GameControllerIcon, GearIcon, HouseIcon, PuzzlePieceIcon, PowerIcon, SquaresFourIcon, TerminalWindowIcon, TrophyIcon, UsersIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FocusItem, RouteAnchor } from "../../../components";
import { IS_DESKTOP } from "../../../constants";
import { getItemFocusTarget } from "../../../helpers";
import type { LibraryGame } from "@types";
import type { FocusOverrides } from "../../../services";
import { BIG_PICTURE_SIDEBAR_POWER_ID, BIG_PICTURE_SIDEBAR_ITEM_IDS, BIG_PICTURE_SIDEBAR_PROFILE_ID, type BigPictureSidebarRouteKey, getBigPictureContentSidebarReturnTargetFromPathname, getBigPictureSidebarItemIdFromPathname } from "../../navigation";
import { PowerMenu } from "../power-menu";

export function SidebarRouter() {
  const { t } = useTranslation("big_picture");
  const [powerMenuVisible, setPowerMenuVisible] = useState(false);
  const basePath = IS_DESKTOP ? "/big-picture" : "";
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const activeSidebarItemId = getBigPictureSidebarItemIdFromPathname(pathname);
  const contentEntryTarget =
    getBigPictureContentSidebarReturnTargetFromPathname(pathname);
  const sidebarItemNavigationOverrides: FocusOverrides = {
    left: {
      type: "block",
    },
    right: contentEntryTarget,
  };

  const routes = (
    [
      {
        key: "home",
        label: "Home",
        path: basePath,
        icon: HouseIcon,
      },
      {
        key: "catalogue",
        label: "Catalogue",
        path: `${basePath}/catalogue`,
        icon: SquaresFourIcon,
      },
      {
        key: "library",
        label: "Library",
        path: `${basePath}/library`,
        icon: BookOpenIcon,
      },
      {
        key: "achievements",
        label: "Conquistas",
        path: `${basePath}/achievements`,
        icon: TrophyIcon,
      },
      {
        key: "downloads",
        label: "Download",
        path: `${basePath}/downloads`,
        icon: DownloadSimpleIcon,
      },
      {
        key: "friends",
        label: "Friends",
        path: `${basePath}/friends`,
        icon: UsersIcon,
      },
      {
        key: "controllers",
        label: "Controles",
        path: `${basePath}/controllers`,
        icon: GameControllerIcon,
      },
      {
        key: "logs",
        label: "Logs",
        path: `${basePath}/logs`,
        icon: TerminalWindowIcon,
      },
      {
        key: "settings",
        label: "Settings",
        path: `${basePath}/settings`,
        icon: GearIcon,
      },
      {
        key: "componentLab",
        label: "Component Lab",
        path: `${basePath}/component-lab`,
        icon: PuzzlePieceIcon,
      },
    ] satisfies Array<{
      key: BigPictureSidebarRouteKey;
      label: string;
      path: string;
      icon: typeof HouseIcon;
    }>
  ).filter((route) => {
    if (import.meta.env.DEV) return true;
    return route.key !== "componentLab";
  });

  const getRouteNavigationOverrides = (index: number): FocusOverrides => {
    const previousRoute = routes[index - 1];
    const nextRoute = routes[index + 1];

    return {
      ...sidebarItemNavigationOverrides,
      up: previousRoute
        ? getItemFocusTarget(BIG_PICTURE_SIDEBAR_ITEM_IDS[previousRoute.key])
        : getItemFocusTarget(BIG_PICTURE_SIDEBAR_PROFILE_ID),
      down: nextRoute
        ? getItemFocusTarget(BIG_PICTURE_SIDEBAR_ITEM_IDS[nextRoute.key])
        : getItemFocusTarget(BIG_PICTURE_SIDEBAR_POWER_ID),
    };
  };

  const lastRoute = routes.at(-1);
  const powerNavigationOverrides: FocusOverrides = {
    ...sidebarItemNavigationOverrides,
    up: lastRoute
      ? getItemFocusTarget(BIG_PICTURE_SIDEBAR_ITEM_IDS[lastRoute.key])
      : getItemFocusTarget(BIG_PICTURE_SIDEBAR_PROFILE_ID),
    down: { type: "block" },
  };

  return (
    <div className="sidebar-router-container">
      {routes.map((route, index) => {
        const itemId = BIG_PICTURE_SIDEBAR_ITEM_IDS[route.key];

        return (
          <RouteAnchor
            key={route.key}
            label={t(route.label)}
            href={route.path}
            icon={<route.icon size={24} />}
            active={activeSidebarItemId === itemId}
            focusId={itemId}
            focusActions={{ primary: () => navigate(route.path) }}
            focusNavigationOverrides={getRouteNavigationOverrides(index)}
          />
        );
      })}

      <div className="state-wrapper">
        <FocusItem
          id={BIG_PICTURE_SIDEBAR_POWER_ID}
          actions={{ primary: () => setPowerMenuVisible(true) }}
          navigationOverrides={powerNavigationOverrides}
          asChild
        >
          <button
            type="button"
            className="route-anchor route-anchor--extra-padding sidebar-action-button"
            onClick={() => setPowerMenuVisible(true)}
            aria-haspopup="dialog"
            aria-expanded={powerMenuVisible}
          >
            <div className="route-anchor__icon route-anchor__icon--small-size">
              <PowerIcon size={24} />
            </div>
            <div className="route-anchor__label">{t("Power")}</div>
          </button>
        </FocusItem>
      </div>
      {powerMenuVisible && (
        <PowerMenu
          visible
          onClose={() => setPowerMenuVisible(false)}
        />
      )}
    </div>
  );
}

export type SidebarRunningGamesById = Record<
  string,
  { sessionDurationInMillis: number }
>;

export interface SidebarLibraryProps {
  library: LibraryGame[];
  runningGamesById: SidebarRunningGamesById;
  onOpenContextMenu?: (
    game: LibraryGame,
    position: { x: number; y: number },
    restoreFocusId: string
  ) => void;
}
