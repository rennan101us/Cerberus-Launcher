import { isNavigationDebugEnabled, type FocusDirection, type FocusOverrideTarget, type FocusTarget } from "../navigation/navigation-types";
import { NavigationServiceLayer6 } from "./navigation.service-layer-6";

export class NavigationServiceLayer7 extends NavigationServiceLayer6 {
  protected logMoveFocusOverrideResolution(options: {
    sourceType: "item" | "region";
    sourceId: string;
    direction: FocusDirection;
    target: FocusOverrideTarget;
    resolvedNodeId: string | null;
  }) {
    if (options.direction !== "up" || !isNavigationDebugEnabled()) {
      return;
    }

    const currentFocusId = this.currentFocusId;
    const currentNode = currentFocusId
      ? (this.nodes.get(currentFocusId) ?? null)
      : null;

    console.info("[BigPictureNavigation] moveFocus override", {
      direction: options.direction,
      sourceType: options.sourceType,
      sourceId: options.sourceId,
      currentFocusId,
      currentNode: currentNode
        ? {
            id: currentNode.id,
            regionId: currentNode.regionId,
            layerId: currentNode.layerId,
            navigationState: currentNode.navigationState,
            override: currentNode.navigationOverrides?.[options.direction],
          }
        : null,
      activeLayerId: this.getActiveLayerId(),
      target: this.getOverrideTargetDebugInfo(
        options.target,
        options.direction,
        options.resolvedNodeId
      ),
      regionIds: Array.from(this.regions.keys()),
      nodeIds: Array.from(this.nodes.keys()),
    });
  }

  protected warnInvalidOverride(options: {
    sourceType: "item" | "region";
    sourceId: string;
    direction: FocusDirection;
    target: FocusOverrideTarget;
  }) {
    if (process.env.NODE_ENV === "production") {
      return;
    }

    const reason = this.getOverrideFailureReason(
      options.target,
      options.direction
    );

    console.warn(
      `Navigation override could not resolve for ${options.sourceType} "${options.sourceId}" on "${options.direction}". Falling back to tree navigation because ${reason}.`,
      {
        sourceType: options.sourceType,
        sourceId: options.sourceId,
        direction: options.direction,
        target: options.target,
        activeLayerId: this.getActiveLayerId(),
        currentFocusId: this.currentFocusId,
      }
    );
  }

  protected getDirectChildTargetForNode(
    regionId: string,
    nodeId: string
  ): FocusTarget | null {
    const node = this.nodes.get(nodeId);

    if (!node) return null;

    if (node.regionId === regionId) {
      return {
        type: "node",
        id: nodeId,
      };
    }

    let currentRegionId: string | null = node.regionId;

    while (currentRegionId) {
      const currentRegion = this.regions.get(currentRegionId);

      if (!currentRegion) return null;

      if (currentRegion.parentRegionId === regionId) {
        return {
          type: "region",
          id: currentRegionId,
        };
      }

      currentRegionId = currentRegion.parentRegionId;
    }

    return null;
  }

  protected getTargetElement(target: FocusTarget): HTMLElement | null {
    if (target.type === "node") {
      return this.nodes.get(target.id)?.getElement?.() ?? null;
    }

    const regionElement = this.regions.get(target.id)?.getElement?.() ?? null;

    if (regionElement) {
      return regionElement;
    }

    const fallbackNodeId = this.getBoundaryNodeInRegion(target.id, "first");

    return fallbackNodeId
      ? (this.nodes.get(fallbackNodeId)?.getElement?.() ?? null)
      : null;
  }

  protected getTargetRect(target: FocusTarget): DOMRect | null {
    const element = this.getTargetElement(target);

    return element?.getBoundingClientRect() ?? null;
  }

  protected resolveTargetToNode(
    target: FocusTarget,
    direction: FocusDirection
  ): string | null {
    if (target.type === "node") {
      return this.isNodeInActiveLayer(target.id) && this.isNodeActive(target.id)
        ? target.id
        : null;
    }

    return this.getEntryNodeForRegion(target.id, direction);
  }

  protected getAxisOverlap(
    startA: number,
    endA: number,
    startB: number,
    endB: number
  ) {
    return Math.max(0, Math.min(endA, endB) - Math.max(startA, startB));
  }

  protected getRectCenter(rect: DOMRect) {
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  }
}
