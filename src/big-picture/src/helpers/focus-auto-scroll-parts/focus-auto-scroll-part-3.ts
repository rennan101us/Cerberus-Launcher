import type { FocusNode, FocusRegion } from "../../services";
import { shouldSuppressNavigationAutoScroll, getKeepVisibleTarget, animateScroll } from "./focus-auto-scroll-part-1";
import { resolveScrollTarget, getScrollBehaviorMode, getPreferCenterTarget, resolveAncestorScrollTarget } from "./focus-auto-scroll-part-2";

export function scrollNavigationIntoView(options: {
  currentFocusId: string | null;
  previousFocusId?: string | null;
  nodes: FocusNode[];
  regions: FocusRegion[];
}): void {
  if (!options.currentFocusId) return;

  const nodesById = new Map(options.nodes.map((node) => [node.id, node]));
  const currentNode = nodesById.get(options.currentFocusId) ?? null;

  if (!currentNode) return;

  const currentElement = currentNode.getElement?.() ?? null;

  if (!currentElement) return;
  if (shouldSuppressNavigationAutoScroll(currentElement)) return;

  const currentTarget = resolveScrollTarget({
    node: currentNode,
    nodes: options.nodes,
    regions: options.regions,
  });

  if (!currentTarget) return;

  const previousNode = options.previousFocusId
    ? (nodesById.get(options.previousFocusId) ?? null)
    : null;
  const previousTarget = previousNode
    ? resolveScrollTarget({
        node: previousNode,
        nodes: options.nodes,
        regions: options.regions,
      })
    : null;

  const behaviorMode = getScrollBehaviorMode(currentTarget, previousTarget);
  const target =
    behaviorMode === "prefer-center"
      ? getPreferCenterTarget(currentTarget.rect, currentTarget.container)
      : getKeepVisibleTarget(currentTarget.rect, currentTarget.container);

  animateScroll(currentTarget.container, target);

  const currentAncestorTarget = resolveAncestorScrollTarget(
    currentTarget,
    currentNode,
    options.regions
  );

  if (!currentAncestorTarget) return;

  const previousAncestorTarget =
    previousNode && previousTarget
      ? resolveAncestorScrollTarget(
          previousTarget,
          previousNode,
          options.regions
        )
      : null;

  const ancestorBehaviorMode = getScrollBehaviorMode(
    currentAncestorTarget,
    previousAncestorTarget
  );

  const ancestorTarget =
    ancestorBehaviorMode === "prefer-center"
      ? getPreferCenterTarget(
          currentAncestorTarget.rect,
          currentAncestorTarget.container
        )
      : getKeepVisibleTarget(
          currentAncestorTarget.rect,
          currentAncestorTarget.container
        );

  animateScroll(currentAncestorTarget.container, ancestorTarget);
}
