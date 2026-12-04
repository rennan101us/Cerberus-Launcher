import type { FocusOverrides } from "../../services";
import { DOWNLOADS_HERO_PAUSE_RESUME_BUTTON_ID } from "../../components/pages/downloads/navigation";
import {
  PREVIEW_SCROLL_ANIMATION_DURATION,
  PREVIEW_SCROLL_SAFE_MARGIN,
  type DragPlacement,
  type DragTarget,
  type PreviewLayoutState,
  type PreviewPlacement,
  type PreviewScrollBehavior,
} from "./downloads-types";
import { clamp, getPreviewPlacement } from "./downloads-layout-helpers";

const previewScrollAnimationFrames = new WeakMap<HTMLElement, number>();

function easeOutCubic(progress: number): number {
  return 1 - Math.pow(1 - progress, 3);
}

export function cancelPreviewScrollAnimation(container: HTMLElement) {
  const animationFrame = previewScrollAnimationFrames.get(container);

  if (animationFrame === undefined) return;

  globalThis.cancelAnimationFrame(animationFrame);
  previewScrollAnimationFrames.delete(container);
}

export function animatePreviewScroll(
  container: HTMLElement,
  targetScrollTop: number
) {
  cancelPreviewScrollAnimation(container);

  const startScrollTop = container.scrollTop;
  const distance = targetScrollTop - startScrollTop;

  if (distance === 0) return;

  const startTime = performance.now();

  const step = (now: number) => {
    const elapsed = now - startTime;
    const progress = clamp(elapsed / PREVIEW_SCROLL_ANIMATION_DURATION, 0, 1);
    const easedProgress = easeOutCubic(progress);

    container.scrollTop = startScrollTop + distance * easedProgress;

    if (progress < 1) {
      previewScrollAnimationFrames.set(
        container,
        globalThis.requestAnimationFrame(step)
      );
      return;
    }

    container.scrollTop = targetScrollTop;
    previewScrollAnimationFrames.delete(container);
  };

  previewScrollAnimationFrames.set(
    container,
    globalThis.requestAnimationFrame(step)
  );
}

export function getDownloadMainFocusId(gameId: string) {
  return `downloads-main-${gameId}`;
}

export function getDownloadPrimaryActionFocusId(gameId: string) {
  return `downloads-primary-${gameId}`;
}

export function getDownloadOptionsActionFocusId(gameId: string) {
  return `downloads-options-${gameId}`;
}

export function getHeroPrimaryFocusId() {
  return DOWNLOADS_HERO_PAUSE_RESUME_BUTTON_ID;
}

export function getRepresentativeFocusIdForPlacement(
  placement: DragPlacement,
  gameId: string
) {
  return placement === "hero"
    ? getHeroPrimaryFocusId()
    : getDownloadMainFocusId(gameId);
}

export function getRepresentativeFocusIdForMoveTarget(
  sourceGameId: string,
  moveTarget: PreviewPlacement | DragTarget
) {
  return moveTarget.kind === "hero"
    ? getHeroPrimaryFocusId()
    : getDownloadMainFocusId(sourceGameId);
}

export function getDownloadMenuPosition(element: HTMLElement) {
  const rect = element.getBoundingClientRect();

  return {
    x: rect.left,
    y: rect.bottom + 4,
  };
}

export function getNextFocusIdInSection(
  gameIds: string[],
  removedGameId: string
) {
  const removedIndex = gameIds.indexOf(removedGameId);
  const remainingGameIds = gameIds.filter((gameId) => gameId !== removedGameId);

  if (!remainingGameIds.length) return null;

  if (removedIndex >= 0 && removedIndex < remainingGameIds.length) {
    return getDownloadMainFocusId(remainingGameIds[removedIndex]);
  }

  return getDownloadMainFocusId(remainingGameIds[remainingGameIds.length - 1]);
}

export function resolvePreviewTargetElement(
  root: HTMLElement,
  state: PreviewLayoutState | null,
  sourceGameId: string | null
) {
  if (!state || !sourceGameId) return null;

  const placement = getPreviewPlacement(state, sourceGameId);
  if (!placement) return null;

  if (placement.kind === "hero") {
    return root.querySelector<HTMLElement>(
      "[data-download-drop-target='hero']"
    );
  }

  return globalThis.document.getElementById(
    getDownloadMainFocusId(sourceGameId)
  );
}

export function scrollPreviewTargetIntoView(
  container: HTMLElement,
  target: HTMLElement,
  behavior: PreviewScrollBehavior,
  options: {
    safeMargin?: number;
    overflowTolerance?: number;
    centerThreshold?: number;
  } = {}
) {
  const containerRect = container.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const maxScrollTop = Math.max(
    0,
    container.scrollHeight - container.clientHeight
  );
  const safeMargin = options.safeMargin ?? PREVIEW_SCROLL_SAFE_MARGIN;
  const overflowTolerance = options.overflowTolerance ?? 0;
  const centerThreshold = options.centerThreshold ?? 0;
  const safeTop = containerRect.top + safeMargin;
  const safeBottom = containerRect.bottom - safeMargin;

  let nextScrollTop = container.scrollTop;

  if (behavior === "prefer-center") {
    const targetCenterY = targetRect.top + targetRect.height / 2;
    const containerCenterY = containerRect.top + containerRect.height / 2;
    const centerDelta = targetCenterY - containerCenterY;

    if (Math.abs(centerDelta) <= centerThreshold) {
      return;
    }

    nextScrollTop = container.scrollTop + centerDelta;
  } else if (targetRect.top < safeTop) {
    if (safeTop - targetRect.top <= overflowTolerance) {
      return;
    }

    nextScrollTop = container.scrollTop + (targetRect.top - safeTop);
  } else if (targetRect.bottom > safeBottom) {
    if (targetRect.bottom - safeBottom <= overflowTolerance) {
      return;
    }

    nextScrollTop = container.scrollTop + (targetRect.bottom - safeBottom);
  } else {
    return;
  }

  animatePreviewScroll(container, clamp(nextScrollTop, 0, maxScrollTop));
}

export function getDragTargetFromPoint(
  root: HTMLElement,
  x: number,
  y: number
) {
  const elements = globalThis.document.elementsFromPoint(x, y);

  for (const candidate of elements) {
    if (!(candidate instanceof HTMLElement)) continue;

    const dropElement = candidate.closest<HTMLElement>(
      "[data-download-drop-role='card'], [data-download-drop-role='container'], [data-download-drop-target='hero']"
    );

    if (!dropElement || !root.contains(dropElement)) {
      continue;
    }

    if (dropElement.dataset.downloadDropTarget === "hero") {
      return { kind: "hero" } satisfies DragTarget;
    }

    const placement = dropElement.dataset.dropPlacement;
    const rawIndex = dropElement.dataset.dropIndex;
    const index = Number(rawIndex ?? "0");

    if (
      (placement !== "queue" && placement !== "paused") ||
      Number.isNaN(index)
    ) {
      continue;
    }

    if (dropElement.dataset.downloadDropRole === "card") {
      const bounds = dropElement.getBoundingClientRect();
      const midpoint = bounds.top + bounds.height / 2;

      return {
        kind: placement,
        index: index + (y >= midpoint ? 1 : 0),
      } satisfies DragTarget;
    }

    return {
      kind: placement,
      index,
    } satisfies DragTarget;
  }

  return null;
}

export function buildDownloadsMainNavigationOverrides(
  sectionItemIds: string[][]
): Record<string, FocusOverrides> {
  const overridesByItemId: Record<string, FocusOverrides> = {};

  for (
    let sectionIndex = 0;
    sectionIndex < sectionItemIds.length;
    sectionIndex += 1
  ) {
    const items = sectionItemIds[sectionIndex];

    if (items.length === 0) continue;

    const previousSectionItems =
      sectionItemIds
        .slice(0, sectionIndex)
        .reverse()
        .find((candidate) => candidate.length > 0) ?? [];
    const nextSectionItems =
      sectionItemIds
        .slice(sectionIndex + 1)
        .find((candidate) => candidate.length > 0) ?? [];

    for (let itemIndex = 0; itemIndex < items.length; itemIndex += 1) {
      const itemId = items[itemIndex];
      const previousItemId =
        items[itemIndex - 1] ?? previousSectionItems.at(-1) ?? null;
      const nextItemId = items[itemIndex + 1] ?? nextSectionItems[0] ?? null;

      overridesByItemId[itemId] = {
        up: previousItemId
          ? {
              type: "item",
              itemId: previousItemId,
            }
          : undefined,
        down: nextItemId
          ? {
              type: "item",
              itemId: nextItemId,
            }
          : {
              type: "block",
            },
      };
    }
  }

  return overridesByItemId;
}
