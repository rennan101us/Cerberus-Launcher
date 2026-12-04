import { type FocusDirection, type Listener, type NavigationDebugSnapshot } from "./navigation/navigation-types";
import { NavigationServiceLayer8 } from "./navigation.service-parts/navigation.service-layer-8";
export * from "./navigation.service-parts/navigation.service-shared";

export class NavigationService extends NavigationServiceLayer8 {
  private static instance: NavigationService;

  public static getInstance(): NavigationService {
    if (!this.instance) {
      this.instance = new NavigationService();
    }
    return this.instance;
  }
  protected moveFocusByTree(
    currentNodeId: string,
    direction: FocusDirection
  ): string | null {
    const currentNode = this.nodes.get(currentNodeId);

    if (!currentNode) return null;

    let currentRegionId: string | null = currentNode.regionId;

    while (currentRegionId) {
      const currentRegion = this.regions.get(currentRegionId);

      if (currentRegion?.layerId !== this.getActiveLayerId()) {
        break;
      }

      const nextNodeId = this.getNextNodeInRegion(
        currentRegionId,
        currentNodeId,
        direction
      );

      if (nextNodeId) {
        if (this.isNodeWithinRegion(currentNodeId, "catalogue-page") &&
            this.isNodeWithinRegion(nextNodeId, "header")) return currentNodeId;
        if (
          this.isNodeWithinRegion(currentNodeId, "bp-music-page") &&
          (this.isNodeWithinRegion(nextNodeId, "header") ||
            (!this.isNodeWithinRegion(currentNodeId, "music-bottom-bar") &&
              this.isNodeWithinRegion(nextNodeId, "music-bottom-bar")))
        ) {
          return currentNodeId;
        }
        return this.setFocus(nextNodeId);
      }

      currentRegionId = currentRegion.parentRegionId ?? null;
    }

    return null;
  }

  public moveFocus(direction: FocusDirection) {
    if (!this.ensureCurrentFocus()) return null;

    const currentNodeId = this.currentFocusId;

    if (!currentNodeId) return null;

    const currentNode = this.nodes.get(currentNodeId);

    if (!currentNode) return null;

    const nodeOverride = currentNode.navigationOverrides?.[direction];

    if (nodeOverride) {
      if (nodeOverride.type === "block") {
        return currentNodeId;
      }

      const overrideNodeId = this.resolveOverrideTargetToNode(
        nodeOverride,
        direction
      );

      this.logMoveFocusOverrideResolution({
        sourceType: "item",
        sourceId: currentNodeId,
        direction,
        target: nodeOverride,
        resolvedNodeId: overrideNodeId,
      });

      if (overrideNodeId) {
        return this.setFocus(overrideNodeId);
      }

      this.warnInvalidOverride({
        sourceType: "item",
        sourceId: currentNodeId,
        direction,
        target: nodeOverride,
      });

      return this.moveFocusByTree(currentNodeId, direction);
    }

    let currentRegionId: string | null = currentNode.regionId;

    while (currentRegionId) {
      const currentRegion = this.regions.get(currentRegionId);

      if (currentRegion?.layerId !== this.getActiveLayerId()) {
        break;
      }
      const regionOverride = currentRegion.navigationOverrides?.[direction];

      if (regionOverride) {
        if (regionOverride.type === "block") {
          return currentNodeId;
        }

        const overrideNodeId = this.resolveOverrideTargetToNode(
          regionOverride,
          direction
        );

        this.logMoveFocusOverrideResolution({
          sourceType: "region",
          sourceId: currentRegionId,
          direction,
          target: regionOverride,
          resolvedNodeId: overrideNodeId,
        });

        if (overrideNodeId) {
          return this.setFocus(overrideNodeId);
        }

        this.warnInvalidOverride({
          sourceType: "region",
          sourceId: currentRegionId,
          direction,
          target: regionOverride,
        });

        return this.moveFocusByTree(currentNodeId, direction);
      }

      currentRegionId = currentRegion.parentRegionId ?? null;
    }

    return this.moveFocusByTree(currentNodeId, direction);
  }

  public getDebugSnapshot(): NavigationDebugSnapshot {
    const layers = this.getLayers();

    return {
      currentFocusId: this.currentFocusId,
      activeLayerId: this.getActiveLayerId(),
      nodeCount: this.nodes.size,
      nodeIds: Array.from(this.nodes.keys()),
      regionCount: this.regions.size,
      regionIds: Array.from(this.regions.keys()),
      layerCount: layers.length,
      layerIds: layers.map((layer) => layer.id),
      listenerCount: this.listeners.size,
      lastFocusedByRegionId: Object.fromEntries(this.lastFocusedByRegionId),
      openerFocusByLayerId: Object.fromEntries(
        layers.map((layer) => [layer.id, layer.openerFocusId])
      ),
      openerRegionByLayerId: Object.fromEntries(
        layers.map((layer) => [layer.id, layer.openerRegionId])
      ),
    };
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);

    return () => {
      this.listeners.delete(listener);
    };
  }
}
