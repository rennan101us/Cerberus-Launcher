import type { BigPictureDownloadListItem } from "./use-big-picture-downloads-page-data";

export type DragPlacement = "hero" | "queue" | "paused";

export type DragSourceData = {
  gameId: string;
  placement: DragPlacement;
};

export type DragTarget =
  | {
      kind: "hero";
    }
  | {
      kind: "paused";
      index: number;
    }
  | {
      kind: "queue";
      index: number;
    };

export type PreviewPlacement =
  | {
      kind: "hero";
    }
  | {
      kind: "queue";
      index: number;
    }
  | {
      kind: "paused";
      index: number;
    };

export type PreviewLayoutState = {
  sourceGameId: string;
  heroId: string | null;
  queueIds: string[];
  pausedIds: string[];
};

export type MoveModeState = PreviewLayoutState & {
  sourcePlacement: DragPlacement;
  moveTarget: PreviewPlacement;
  originalHeroId: string | null;
  originalQueueIds: string[];
  originalPausedIds: string[];
  isCommitting: boolean;
};

export type OptimisticCommitState = {
  sourceGameId: string;
  sourcePlacement: DragPlacement;
  targetPlacement: PreviewPlacement;
  layout: PreviewLayoutState;
};

export type DownloadMenuState = {
  item: BigPictureDownloadListItem | null;
  section: "queue" | "paused" | "completed" | null;
  position: { x: number; y: number };
  restoreFocusId: string | null;
  visible: boolean;
};

export type DownloadSection = "hero" | "queue" | "paused" | "completed";

export type PreviewScrollBehavior = "keep-visible" | "prefer-center";

export const PREVIEW_SCROLL_SAFE_MARGIN = 96;
export const PREVIEW_SCROLL_ANIMATION_DURATION = 180;
export const MOVE_MODE_CROSS_SECTION_CENTER_THRESHOLD = 96;
export const DRAG_EDGE_SCROLL_ZONE_PX = 120;
export const DRAG_EDGE_SCROLL_MIN_STEP_PX = 8;
export const DRAG_EDGE_SCROLL_MAX_STEP_PX = 30;

export const DOWNLOADS_REGION_NAVIGATION_ORDER = {
  hero: 0,
  queue: 1,
  paused: 2,
  completed: 3,
} as const;

export const noop = () => undefined;

export function cx(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}
