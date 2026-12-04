import cn from "classnames";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BumperBadge, FocusItem } from "../../../components";
import { IS_DESKTOP } from "../../../constants";
import { useGamepad } from "../../../hooks";
import { NavigationAudioService, NavigationService, type FocusOverrides } from "../../../services";
import { useInputModeStore, useNavigationStore, useVirtualKeyboardStore } from "../../../stores";
import { GamepadButtonType } from "../../../types";
import { BIG_PICTURE_APP_LAYER_ID, BIG_PICTURE_SIDEBAR_ITEM_IDS, getBigPictureSidebarItemIdFromPathname } from "../../navigation";
import { isNintendoGamepadName, HEADER_NAV_ROUTES, TRIGGER_COOLDOWN_MS, isEditableElement } from "./header-nav-part-1";
import type { HeaderNavProps } from "./header-nav-part-1";

export function HeaderNav({
  leftNeighborId,
  rightNeighborId,
}: Readonly<HeaderNavProps>) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { t } = useTranslation();
  const {
    activeGamepad,
    connectedGamepads,
    isActiveGamepadEvent,
    onButtonPressed,
  } = useGamepad();
  const currentFocusId = useNavigationStore((state) => state.currentFocusId);
  const inputMode = useInputModeStore((state) => state.mode);
  const isGamepadMode = inputMode === "gamepad";
  const virtualKeyboardTarget = useVirtualKeyboardStore(
    (state) => state.target
  );
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const lastTriggerTimeRef = useRef(0);

  const basePath = IS_DESKTOP ? "/big-picture" : "";
  const activeItemId = getBigPictureSidebarItemIdFromPathname(pathname);
  const primaryGamepad = activeGamepad ?? connectedGamepads[0] ?? null;
  const hasConnectedGamepad = Boolean(primaryGamepad);
  const isNintendo = isNintendoGamepadName(primaryGamepad?.name);

  const routes = useMemo(
    () =>
      HEADER_NAV_ROUTES.map((route) => ({
        ...route,
        id: BIG_PICTURE_SIDEBAR_ITEM_IDS[route.key],
        path: route.suffix ? `${basePath}${route.suffix}` : basePath || "/",
        label: t(route.labelKey, { defaultValue: route.fallbackLabel }),
      })),
    [basePath, t]
  );

  const activeIndex = useMemo(() => {
    const idx = routes.findIndex((route) => route.id === activeItemId);
    return idx >= 0 ? idx : 0;
  }, [activeItemId, routes]);

  const navigateToIndex = useCallback(
    (index: number) => {
      const target = routes[index];
      if (!target) return;
      navigate(target.path);
    },
    [navigate, routes]
  );

  const stepRoute = useCallback(
    (delta: -1 | 1) => {
      const now = Date.now();
      if (now - lastTriggerTimeRef.current < TRIGGER_COOLDOWN_MS) return;

      const nav = NavigationService.getInstance();
      if (nav.getActiveLayerId() !== BIG_PICTURE_APP_LAYER_ID) return;
      if (virtualKeyboardTarget !== null) return;

      lastTriggerTimeRef.current = now;
      const nextIndex = (activeIndex + delta + routes.length) % routes.length;
      navigateToIndex(nextIndex);
      NavigationAudioService.getInstance().play("scroll");
    },
    [activeIndex, navigateToIndex, routes.length, virtualKeyboardTarget]
  );

  useEffect(() => {
    const unsubLeft = onButtonPressed(
      GamepadButtonType.LEFT_TRIGGER,
      (event) => {
        if (!isActiveGamepadEvent(event)) return;
        stepRoute(-1);
      }
    );
    const unsubRight = onButtonPressed(
      GamepadButtonType.RIGHT_TRIGGER,
      (event) => {
        if (!isActiveGamepadEvent(event)) return;
        stepRoute(1);
      }
    );

    return () => {
      unsubLeft();
      unsubRight();
    };
  }, [isActiveGamepadEvent, onButtonPressed, stepRoute]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableElement(event.target)) return;
      if (virtualKeyboardTarget !== null) return;

      const nav = NavigationService.getInstance();
      if (nav.getActiveLayerId() !== BIG_PICTURE_APP_LAYER_ID) return;

      const digit = Number(event.key);
      if (Number.isInteger(digit) && digit >= 1 && digit <= routes.length) {
        event.preventDefault();
        navigateToIndex(digit - 1);
      }
    };

    globalThis.window.addEventListener("keydown", handleKeyDown);
    return () => {
      globalThis.window.removeEventListener("keydown", handleKeyDown);
    };
  }, [navigateToIndex, routes.length, virtualKeyboardTarget]);

  const expandedKey = useMemo(() => {
    if (hoveredKey) return hoveredKey;
    const focusedRoute = routes.find((route) => route.id === currentFocusId);
    if (focusedRoute) return focusedRoute.key;
    const activeRoute = routes.find((route) => route.id === activeItemId);
    return activeRoute?.key ?? null;
  }, [activeItemId, currentFocusId, hoveredKey, routes]);

  return (
    <nav
      className="header__nav"
      aria-label={t("Main navigation", { defaultValue: "Navegação principal" })}
    >
      <BumperBadge
        label={isNintendo ? "ZL" : "LT"}
        className="header__nav-trigger-badge"
      />

      <div className="header__nav-items" onMouseLeave={() => setHoveredKey(null)}>
        {routes.map((route, index) => {
          const Icon = route.icon;
          const isActive = route.id === activeItemId;
          const isExpanded = expandedKey === route.key;
          const prevRoute = routes[index - 1];
          const nextRoute = routes[index + 1];

          const navigationOverrides: FocusOverrides = {
            left: prevRoute
              ? { type: "item", itemId: prevRoute.id }
              : leftNeighborId
                ? { type: "item", itemId: leftNeighborId }
                : { type: "block" },
            right: nextRoute
              ? { type: "item", itemId: nextRoute.id }
              : rightNeighborId
                ? { type: "item", itemId: rightNeighborId }
                : { type: "block" },
          };

          const navButton = (
            <button
              key={isGamepadMode ? route.key : undefined}
              type="button"
              className={cn("header__nav-item", {
                "header__nav-item--active": isActive,
                "header__nav-item--expanded": isExpanded,
              })}
              aria-label={route.label}
              aria-current={isActive ? "page" : undefined}
              title={`${route.label} (${index + 1})`}
              onClick={() => navigate(route.path)}
              onMouseEnter={() => setHoveredKey(route.key)}
            >
              <span className="header__nav-icon-wrap">
                <Icon size={20} weight={isActive ? "fill" : "regular"} />
                {route.key === "controllers" && hasConnectedGamepad ? (
                  <span
                    className="header__nav-gamepad-dot"
                    title={primaryGamepad?.name}
                  />
                ) : null}
              </span>
              <span className="header__nav-label">{route.label}</span>
            </button>
          );

          if (isGamepadMode) {
            return navButton;
          }

          return (
            <FocusItem
              key={route.key}
              id={route.id}
              actions={{ primary: () => navigate(route.path) }}
              navigationOverrides={navigationOverrides}
              asChild
            >
              {navButton}
            </FocusItem>
          );
        })}
      </div>

      <BumperBadge
        label={isNintendo ? "ZR" : "RT"}
        className="header__nav-trigger-badge"
      />
    </nav>
  );
}
