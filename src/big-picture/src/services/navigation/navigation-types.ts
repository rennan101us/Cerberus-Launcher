export type FocusDirection = "up" | "down" | "left" | "right";
export type FocusOrientation = "vertical" | "horizontal" | "grid";
export type FocusAutoScrollMode = "item" | "region" | "row" | "auto";
export type NavigationNodeState = "active" | "disabled" | "hidden";
export type FocusElementGetter = () => HTMLElement | null;
export type FocusOverrideTarget =
  | {
      type: "item";
      itemId: string;
    }
  | {
      type: "region";
      regionId: string;
      entryDirection?: FocusDirection;
      initialFocusId?: string;
      preferRememberedFocus?: boolean;
    }
  | {
      type: "block";
    };
export type FocusOverrides = Partial<
  Record<FocusDirection, FocusOverrideTarget>
>;

export const ROOT_NAVIGATION_LAYER_ID = "navigation-root-layer";

export interface FocusNode {
  id: string;
  regionId: string;
  layerId: string;
  navigationState: NavigationNodeState;
  navigationOrder?: number;
  navigationOverrides?: FocusOverrides;
  getElement: FocusElementGetter;
}

export interface FocusRegion {
  id: string;
  parentRegionId: string | null;
  orientation: FocusOrientation;
  layerId: string;
  navigationOrder?: number;
  navigationOverrides?: FocusOverrides;
  autoScrollMode?: FocusAutoScrollMode;
  getElement: FocusElementGetter;
  getScrollAnchor?: FocusElementGetter;
}

export interface FocusLayer {
  id: string;
  rootRegionId: string | null;
  openerFocusId: string | null;
  openerRegionId: string | null;
}

export interface FocusRegionRecord extends FocusRegion {
  isPersistent: boolean;
}

export interface FocusLayerRecord extends FocusLayer {
  isPersistent: boolean;
  explicitRootRegionId: string | null;
  hasWarnedAboutMultipleRoots: boolean;
  restoreFocusOnUnmount: () => boolean;
}

export type Listener = () => void;
export type FocusTarget = { type: "node" | "region"; id: string };
export type FocusBoundary = "first" | "last";
export type PendingInitialFocusRequest = {
  layerId: string;
  initialFocusId?: string;
  initialFocusRegionId?: string;
};

export interface SetFocusRegionOptions {
  initialFocusId?: string;
  preferRememberedFocus?: boolean;
}

export interface NavigationDebugSnapshot {
  currentFocusId: string | null;
  activeLayerId: string | null;
  nodeCount: number;
  nodeIds: string[];
  regionCount: number;
  regionIds: string[];
  layerCount: number;
  layerIds: string[];
  listenerCount: number;
  lastFocusedByRegionId: Record<string, string>;
  openerFocusByLayerId: Record<string, string | null>;
  openerRegionByLayerId: Record<string, string | null>;
}

const NAVIGATION_DEBUG_STORAGE_KEY = "hydra:big-picture:navigation-debug";

export function isNavigationDebugEnabled() {
  const env = import.meta.env as unknown as Record<
    string,
    string | boolean | undefined
  >;

  if (
    env.RENDERER_VITE_BIG_PICTURE_NAV_DEBUG === "true" ||
    env.RENDERER_VITE_BIG_PICTURE_NAV_DEBUG === true ||
    env.VITE_BIG_PICTURE_NAV_DEBUG === "true" ||
    env.VITE_BIG_PICTURE_NAV_DEBUG === true
  ) {
    return true;
  }

  if (typeof globalThis.window === "undefined") {
    return false;
  }

  try {
    const storageValue = globalThis.window.localStorage.getItem(
      NAVIGATION_DEBUG_STORAGE_KEY
    );
    const locationValue = `${globalThis.window.location.search}${globalThis.window.location.hash}`;

    return (
      storageValue === "1" ||
      storageValue === "true" ||
      locationValue.includes("navigationDebug=1") ||
      locationValue.includes("navigationDebug=true")
    );
  } catch {
    return false;
  }
}
