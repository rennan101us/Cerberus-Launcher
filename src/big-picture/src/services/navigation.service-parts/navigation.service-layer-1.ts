import { ROOT_NAVIGATION_LAYER_ID, type FocusBoundary, type FocusLayerRecord, type FocusNode, type FocusRegionRecord, type FocusTarget, type Listener, type PendingInitialFocusRequest } from "../navigation/navigation-types";

export class NavigationServiceLayer1 {

  protected readonly nodes = new Map<string, FocusNode>();

  protected readonly regions = new Map<string, FocusRegionRecord>();

  protected readonly layers = new Map<string, FocusLayerRecord>();

  protected layerStack: string[] = [ROOT_NAVIGATION_LAYER_ID];

  protected readonly regionChildren = new Map<string, FocusTarget[]>();

  protected readonly regionChildOrder = new Map<string, Map<string, number>>();

  protected readonly regionChildOrderCounter = new Map<string, number>();

  protected currentFocusId: string | null = null;

  protected readonly listeners = new Set<Listener>();

  protected readonly lastFocusedByRegionId = new Map<string, string>();

  protected readonly pendingInitialFocusByLayerId = new Map<
    string,
    PendingInitialFocusRequest
  >();

  protected pendingRequestedFocusId: string | null = null;

  public constructor() {
    this.layers.set(ROOT_NAVIGATION_LAYER_ID, {
      id: ROOT_NAVIGATION_LAYER_ID,
      rootRegionId: null,
      openerFocusId: null,
      openerRegionId: null,
      isPersistent: true,
      explicitRootRegionId: null,
      hasWarnedAboutMultipleRoots: false,
      restoreFocusOnUnmount: () => true,
    });
  }


  protected getTopLevelRegionIdsForLayer(layerId: string) {
    return Array.from(this.regions.values())
      .filter(
        (region) => region.layerId === layerId && region.parentRegionId === null
      )
      .map((region) => region.id);
  }

  protected getEffectiveRootRegionIdForLayer(layer: FocusLayerRecord) {
    if (
      layer.explicitRootRegionId !== null &&
      this.regions.has(layer.explicitRootRegionId)
    ) {
      return layer.explicitRootRegionId;
    }

    if (layer.explicitRootRegionId !== null) {
      return null;
    }

    return this.getTopLevelRegionIdsForLayer(layer.id)[0] ?? null;
  }

  protected reconcileLayerRootRegion(layerId: string) {
    if (layerId === ROOT_NAVIGATION_LAYER_ID) {
      return;
    }

    const layer = this.layers.get(layerId);

    if (!layer) return;

    const nextRootRegionId = this.getEffectiveRootRegionIdForLayer(layer);
    const topLevelRegionIds = this.getTopLevelRegionIdsForLayer(layerId);
    const shouldWarnAboutMultipleRoots =
      layer.explicitRootRegionId === null && topLevelRegionIds.length > 1;

    if (
      shouldWarnAboutMultipleRoots &&
      !layer.hasWarnedAboutMultipleRoots &&
      process.env.NODE_ENV !== "production"
    ) {
      console.warn(
        `Navigation layer "${layerId}" registered multiple root regions without an explicit rootRegionId. Using "${topLevelRegionIds[0]}" as the effective root region. Prefer a single root region or pass rootRegionId explicitly to avoid ambiguous layer structure.`,
        {
          layerId,
          topLevelRegionIds,
          effectiveRootRegionId: topLevelRegionIds[0] ?? null,
        }
      );
    }

    if (
      layer.rootRegionId === nextRootRegionId &&
      layer.hasWarnedAboutMultipleRoots === shouldWarnAboutMultipleRoots
    ) {
      return;
    }

    this.layers.set(layerId, {
      ...layer,
      rootRegionId: nextRootRegionId,
      hasWarnedAboutMultipleRoots: shouldWarnAboutMultipleRoots,
    });
  }

  public isNodeActive(nodeId: string) {
    return this.nodes.get(nodeId)?.navigationState === "active";
  }

  public getActiveLayerId(): string | null {
    return this.layerStack.at(-1) ?? null;
  }

  protected isNodeInLayer(nodeId: string, layerId: string) {
    return this.nodes.get(nodeId)?.layerId === layerId;
  }

  protected isNodeInActiveLayer(nodeId: string) {
    const activeLayerId = this.getActiveLayerId();

    return activeLayerId ? this.isNodeInLayer(nodeId, activeLayerId) : false;
  }

  protected updateLastFocusedForNode(nodeId: string) {
    const node = this.nodes.get(nodeId);

    if (!node) return;

    let regionId: string | null = node.regionId;

    while (regionId) {
      this.lastFocusedByRegionId.set(regionId, nodeId);
      regionId = this.regions.get(regionId)?.parentRegionId ?? null;
    }
  }

  protected notify() {
    this.listeners.forEach((listener) => listener());
  }

  public setFocus(id: string) {
    const node = this.nodes.get(id);

    if (!node) return null;
    if (!this.isNodeActive(id)) return null;
    if (!this.isNodeInActiveLayer(id)) return null;
    if (this.currentFocusId === id) return id;

    this.currentFocusId = node.id;
    this.updateLastFocusedForNode(node.id);
    this.notify();
    return node.id;
  }

  protected tryResolvePendingRequestedFocus() {
    const pendingFocusId = this.pendingRequestedFocusId;

    if (!pendingFocusId) return false;

    if (!this.nodes.has(pendingFocusId)) {
      this.pendingRequestedFocusId = null;
      return false;
    }

    if (!this.isNodeActive(pendingFocusId)) {
      return false;
    }

    if (!this.isNodeInActiveLayer(pendingFocusId)) {
      return false;
    }

    this.pendingRequestedFocusId = null;
    return this.setFocus(pendingFocusId) === pendingFocusId;
  }

  protected isRegionInLayer(regionId: string, layerId: string) {
    return this.regions.get(regionId)?.layerId === layerId;
  }

  protected isRegionInActiveLayer(regionId: string) {
    const activeLayerId = this.getActiveLayerId();

    return activeLayerId
      ? this.isRegionInLayer(regionId, activeLayerId)
      : false;
  }

  protected isNodeWithinRegion(nodeId: string, regionId: string): boolean {
    const node = this.nodes.get(nodeId);

    if (!node) return false;

    let currentRegionId: string | null = node.regionId;

    while (currentRegionId) {
      if (currentRegionId === regionId) {
        return true;
      }

      currentRegionId =
        this.regions.get(currentRegionId)?.parentRegionId ?? null;
    }

    return false;
  }

  protected getBoundaryNodeInRegion(
    regionId: string,
    boundary: FocusBoundary
  ): string | null {
    const region = this.regions.get(regionId);

    if (region?.layerId !== this.getActiveLayerId()) {
      return null;
    }

    const children = this.regionChildren.get(regionId) ?? [];
    const orderedChildren =
      boundary === "first" ? children : [...children].reverse();

    for (const child of orderedChildren) {
      if (
        child.type === "node" &&
        this.isNodeInActiveLayer(child.id) &&
        this.isNodeActive(child.id)
      ) {
        return child.id;
      }

      if (child.type === "region") {
        const descendantNodeId = this.getBoundaryNodeInRegion(
          child.id,
          boundary
        );

        if (descendantNodeId) {
          return descendantNodeId;
        }
      }
    }

    return null;
  }
}
