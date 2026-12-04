import type {
  DragPlacement,
  DragSourceData,
  DragTarget,
  MoveModeState,
  PreviewLayoutState,
  PreviewPlacement,
} from "./downloads-types";

export function isDragSourceData(value: unknown): value is DragSourceData {
  if (!value || typeof value !== "object") return false;

  const candidate = value as Record<string, unknown>;

  return (
    typeof candidate.gameId === "string" &&
    (candidate.placement === "hero" ||
      candidate.placement === "queue" ||
      candidate.placement === "paused")
  );
}

export function getDragTargetFromData(
  value: Record<string, unknown>
): DragTarget | null {
  if (value.kind === "hero") return { kind: "hero" };
  if (value.kind === "paused" && typeof value.index === "number") {
    return { kind: "paused", index: value.index };
  }

  if (value.kind === "queue" && typeof value.index === "number") {
    return { kind: "queue", index: value.index };
  }

  return null;
}

export function areTargetsEqual(
  left: DragTarget | null,
  right: DragTarget | null
) {
  if (!left || !right) return left === right;
  if (left.kind !== right.kind) return false;
  if (left.kind === "queue" && right.kind === "queue") {
    return left.index === right.index;
  }
  if (left.kind === "paused" && right.kind === "paused") {
    return left.index === right.index;
  }
  return true;
}

export function getReorderedTargetIndex(
  targetIndex: number,
  sourceIndex: number
) {
  return targetIndex > sourceIndex ? targetIndex - 1 : targetIndex;
}

export function swapItemsAtIndices(
  items: string[],
  leftIndex: number,
  rightIndex: number
) {
  const next = [...items];
  const temporary = next[leftIndex];
  next[leftIndex] = next[rightIndex];
  next[rightIndex] = temporary;
  return next;
}

export function clampInsertionIndex(targetIndex: number, length: number) {
  return Math.max(0, Math.min(targetIndex, length));
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function insertAtIndex(
  items: string[],
  targetIndex: number,
  gameId: string
) {
  const next = [...items];
  const safeIndex = clampInsertionIndex(targetIndex, next.length);
  next.splice(safeIndex, 0, gameId);
  return next;
}

export function areIdListsEqual(left: string[], right: string[]) {
  if (left.length !== right.length) return false;

  return left.every((value, index) => value === right[index]);
}

export function arePreviewLayoutsEqual(
  left: PreviewLayoutState | null,
  right: PreviewLayoutState | null
) {
  if (!left || !right) return left === right;

  return (
    left.sourceGameId === right.sourceGameId &&
    left.heroId === right.heroId &&
    areIdListsEqual(left.queueIds, right.queueIds) &&
    areIdListsEqual(left.pausedIds, right.pausedIds)
  );
}

export function buildPreviewLayoutState(
  base: PreviewLayoutState,
  sourcePlacement: DragPlacement,
  targetPlacement: DragTarget,
  canPromoteToHero: boolean
): PreviewLayoutState {
  const sourceGameId = base.sourceGameId;
  const baseQueueIds = base.queueIds.filter((id) => id !== sourceGameId);
  const basePausedIds = base.pausedIds.filter((id) => id !== sourceGameId);

  if (targetPlacement.kind === "hero") {
    if (sourcePlacement === "hero" || !canPromoteToHero) {
      return base;
    }

    return {
      sourceGameId,
      heroId: sourceGameId,
      queueIds: base.heroId ? [base.heroId, ...baseQueueIds] : baseQueueIds,
      pausedIds: basePausedIds,
    };
  }

  if (targetPlacement.kind === "queue") {
    let heroId = base.heroId;
    let queueIds = baseQueueIds;
    let targetIndex = targetPlacement.index;

    if (sourcePlacement === "queue") {
      const sourceIndex = base.queueIds.indexOf(sourceGameId);

      if (sourceIndex >= 0) {
        targetIndex = getReorderedTargetIndex(
          targetPlacement.index,
          sourceIndex
        );
      }
    }

    if (sourcePlacement === "hero") {
      if (base.queueIds.length > 0) {
        targetIndex = Math.max(0, targetIndex - 1);
      }

      heroId = baseQueueIds[0] ?? null;
      queueIds = heroId ? baseQueueIds.slice(1) : baseQueueIds;
    }

    return {
      sourceGameId,
      heroId,
      queueIds: insertAtIndex(queueIds, targetIndex, sourceGameId),
      pausedIds: basePausedIds,
    };
  }

  let heroId = base.heroId;
  let queueIds = baseQueueIds;
  let targetIndex = targetPlacement.index;

  if (sourcePlacement === "paused") {
    const sourceIndex = base.pausedIds.indexOf(sourceGameId);

    if (sourceIndex >= 0) {
      targetIndex = getReorderedTargetIndex(targetPlacement.index, sourceIndex);
    }
  }

  if (sourcePlacement === "hero") {
    heroId = baseQueueIds[0] ?? null;
    queueIds = heroId ? baseQueueIds.slice(1) : baseQueueIds;
  }

  return {
    sourceGameId,
    heroId,
    queueIds,
    pausedIds: insertAtIndex(basePausedIds, targetIndex, sourceGameId),
  };
}

export function getPreviewPlacement(
  state: PreviewLayoutState,
  gameId: string
): PreviewPlacement | null {
  if (state.heroId === gameId) {
    return { kind: "hero" };
  }

  const queueIndex = state.queueIds.indexOf(gameId);

  if (queueIndex >= 0) {
    return { kind: "queue", index: queueIndex };
  }

  const pausedIndex = state.pausedIds.indexOf(gameId);

  if (pausedIndex >= 0) {
    return { kind: "paused", index: pausedIndex };
  }

  return null;
}

export function getTargetForPlacement(
  placement: DragPlacement,
  index: number
): PreviewPlacement {
  if (placement === "hero") {
    return { kind: "hero" };
  }

  return { kind: placement, index };
}

export function getPreviewPlacementKey(
  state: PreviewLayoutState | null,
  sourceGameId: string | null
) {
  if (!state || !sourceGameId) return null;

  const placement = getPreviewPlacement(state, sourceGameId);
  if (!placement) return null;

  return placement.kind === "hero"
    ? "hero"
    : `${placement.kind}:${placement.index}`;
}

export function getNextMoveTarget(
  state: MoveModeState,
  direction: "up" | "down",
  canPromoteToHero: boolean
): PreviewPlacement | null {
  const placement = getPreviewPlacement(state, state.sourceGameId);

  if (!placement) return null;

  if (direction === "up") {
    if (placement.kind === "hero") return null;

    if (placement.kind === "queue") {
      if (placement.index > 0) {
        return { kind: "queue", index: placement.index - 1 };
      }
      return canPromoteToHero ? { kind: "hero" } : null;
    }

    if (placement.index > 0) {
      return { kind: "paused", index: placement.index - 1 };
    }

    return { kind: "queue", index: state.queueIds.length };
  }

  if (placement.kind === "hero") {
    if (state.queueIds.length > 0) return { kind: "queue", index: 0 };
    if (state.pausedIds.length > 0) return { kind: "paused", index: 0 };
    return null;
  }

  if (placement.kind === "queue") {
    if (placement.index < state.queueIds.length - 1) {
      return { kind: "queue", index: placement.index + 1 };
    }
    return { kind: "paused", index: 0 };
  }

  if (placement.index < state.pausedIds.length - 1) {
    return { kind: "paused", index: placement.index + 1 };
  }

  return null;
}

export function applyPreviewPlacementToMoveModeState(
  state: MoveModeState,
  moveTarget: PreviewPlacement,
  canPromoteToHero: boolean
): MoveModeState {
  const placement = getPreviewPlacement(state, state.sourceGameId);
  if (!placement) return state;

  const sourceGameId = state.sourceGameId;

  if (placement.kind === moveTarget.kind) {
    if (
      placement.kind === "hero" ||
      ("index" in placement &&
        "index" in moveTarget &&
        placement.index === moveTarget.index)
    ) {
      return state;
    }
  }

  if (placement.kind === "hero" && moveTarget.kind === "queue") {
    const [nextHeroId, ...remainingQueueIds] = state.queueIds;
    if (!nextHeroId) return state;
    return {
      ...state,
      heroId: nextHeroId,
      queueIds: [sourceGameId, ...remainingQueueIds],
      moveTarget,
    };
  }

  if (placement.kind === "hero" && moveTarget.kind === "paused") {
    const [nextHeroId, ...remainingPausedIds] = state.pausedIds;
    if (!nextHeroId) return state;
    return {
      ...state,
      heroId: nextHeroId,
      pausedIds: [sourceGameId, ...remainingPausedIds],
      moveTarget,
    };
  }

  if (placement.kind === "queue" && moveTarget.kind === "hero") {
    if (!canPromoteToHero) return state;
    return {
      ...state,
      heroId: sourceGameId,
      queueIds: [
        ...(state.heroId ? [state.heroId] : []),
        ...state.queueIds.filter((id) => id !== sourceGameId),
      ],
      moveTarget,
    };
  }

  if (placement.kind === "queue" && moveTarget.kind === "queue") {
    return {
      ...state,
      queueIds: swapItemsAtIndices(
        state.queueIds,
        placement.index,
        moveTarget.index
      ),
      moveTarget,
    };
  }

  if (placement.kind === "queue" && moveTarget.kind === "paused") {
    return {
      ...state,
      queueIds: state.queueIds.filter((id) => id !== sourceGameId),
      pausedIds: [sourceGameId, ...state.pausedIds],
      moveTarget,
    };
  }

  if (placement.kind === "paused" && moveTarget.kind === "hero") {
    if (!canPromoteToHero) return state;
    return {
      ...state,
      heroId: sourceGameId,
      queueIds: [...(state.heroId ? [state.heroId] : []), ...state.queueIds],
      pausedIds: state.pausedIds.filter((id) => id !== sourceGameId),
      moveTarget,
    };
  }

  if (placement.kind === "paused" && moveTarget.kind === "queue") {
    return {
      ...state,
      queueIds: [...state.queueIds, sourceGameId],
      pausedIds: state.pausedIds.filter((id) => id !== sourceGameId),
      moveTarget,
    };
  }

  if (placement.kind === "paused" && moveTarget.kind === "paused") {
    return {
      ...state,
      pausedIds: swapItemsAtIndices(
        state.pausedIds,
        placement.index,
        moveTarget.index
      ),
      moveTarget,
    };
  }

  return state;
}
