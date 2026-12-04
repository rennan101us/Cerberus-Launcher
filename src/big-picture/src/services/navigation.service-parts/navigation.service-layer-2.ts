import { ROOT_NAVIGATION_LAYER_ID, type FocusBoundary, type FocusDirection, type FocusLayerRecord, type SetFocusRegionOptions } from "../navigation/navigation-types";
import { NavigationServiceLayer1 } from "./navigation.service-layer-1";

export class NavigationServiceLayer2 extends NavigationServiceLayer1 {
  protected getBoundaryForEntryDirection(
    direction: FocusDirection
  ): FocusBoundary {
    return direction === "right" || direction === "down" ? "first" : "last";
  }

  protected getEntryNodeForRegion(
    regionId: string,
    direction: FocusDirection,
    options: SetFocusRegionOptions = {}
  ): string | null {
    if (!this.isRegionInActiveLayer(regionId)) {
      return null;
    }

    const rememberedNodeId =
      options.preferRememberedFocus === false
        ? null
        : this.lastFocusedByRegionId.get(regionId);

    if (
      rememberedNodeId &&
      this.nodes.has(rememberedNodeId) &&
      this.isNodeActive(rememberedNodeId) &&
      this.isNodeWithinRegion(rememberedNodeId, regionId) &&
      this.isNodeInActiveLayer(rememberedNodeId)
    ) {
      return rememberedNodeId;
    }

    if (
      options.initialFocusId &&
      this.nodes.has(options.initialFocusId) &&
      this.isNodeActive(options.initialFocusId) &&
      this.isNodeWithinRegion(options.initialFocusId, regionId) &&
      this.isNodeInActiveLayer(options.initialFocusId)
    ) {
      return options.initialFocusId;
    }

    return this.getBoundaryNodeInRegion(
      regionId,
      this.getBoundaryForEntryDirection(direction)
    );
  }

  protected resolveFirstAvailableFocus(): string | null {
    const activeLayerId = this.getActiveLayerId();
    const activeLayer = activeLayerId ? this.layers.get(activeLayerId) : null;

    if (
      activeLayer?.rootRegionId &&
      this.regions.has(activeLayer.rootRegionId)
    ) {
      const nodeId = this.getBoundaryNodeInRegion(
        activeLayer.rootRegionId,
        "first"
      );

      if (nodeId) return nodeId;
    }

    for (const region of this.regions.values()) {
      if (region.layerId !== activeLayerId || region.parentRegionId !== null) {
        continue;
      }

      const nodeId = this.getBoundaryNodeInRegion(region.id, "first");

      if (nodeId) return nodeId;
    }

    for (const node of this.nodes.values()) {
      if (node.layerId === activeLayerId && this.isNodeActive(node.id)) {
        return node.id;
      }
    }

    return null;
  }

  protected restoreFocusForLayer(layer: FocusLayerRecord) {
    const nextActiveLayerId = this.getActiveLayerId();

    if (
      layer.openerFocusId &&
      this.nodes.has(layer.openerFocusId) &&
      this.isNodeActive(layer.openerFocusId) &&
      this.isNodeInActiveLayer(layer.openerFocusId)
    ) {
      return layer.openerFocusId;
    }

    if (
      layer.openerRegionId &&
      this.regions.has(layer.openerRegionId) &&
      nextActiveLayerId !== null &&
      this.isRegionInLayer(layer.openerRegionId, nextActiveLayerId)
    ) {
      return this.getEntryNodeForRegion(layer.openerRegionId, "right");
    }

    return this.resolveFirstAvailableFocus();
  }

  public registerLayer(layer: {
    id: string;
    rootRegionId?: string | null;
    isPersistent?: boolean;
    restoreFocusOnUnmount?: boolean | (() => boolean);
  }) {
    if (layer.id === ROOT_NAVIGATION_LAYER_ID) {
      throw new Error(
        `Focus layer "${ROOT_NAVIGATION_LAYER_ID}" is reserved for the implicit root layer.`
      );
    }

    const existingLayer = this.layers.get(layer.id);

    if (existingLayer) {
      throw new Error(`Focus layer "${layer.id}" is already registered.`);
    }

    const openerFocusId =
      this.currentFocusId && this.nodes.has(this.currentFocusId)
        ? this.currentFocusId
        : null;

    const openerRegionId = openerFocusId
      ? (this.nodes.get(openerFocusId)?.regionId ?? null)
      : null;
    const restoreFocusOnUnmount = layer.restoreFocusOnUnmount;

    this.layers.set(layer.id, {
      id: layer.id,
      rootRegionId: layer.rootRegionId ?? null,
      openerFocusId,
      openerRegionId,
      isPersistent: Boolean(layer.isPersistent),
      explicitRootRegionId: layer.rootRegionId ?? null,
      hasWarnedAboutMultipleRoots: false,
      restoreFocusOnUnmount:
        typeof restoreFocusOnUnmount === "function"
          ? restoreFocusOnUnmount
          : () => restoreFocusOnUnmount ?? true,
    });

    this.layerStack.push(layer.id);
    this.reconcileLayerRootRegion(layer.id);
    this.currentFocusId = null;
    this.tryResolvePendingRequestedFocus();
    this.notify();

    return () => {
      const registeredLayer = this.layers.get(layer.id);

      if (!registeredLayer) return;

      const wasActiveLayer = this.getActiveLayerId() === layer.id;

      this.layerStack = this.layerStack.filter(
        (stackLayerId) => stackLayerId !== layer.id
      );

      this.pendingInitialFocusByLayerId.delete(layer.id);
      this.layers.delete(layer.id);

      if (wasActiveLayer) {
        this.currentFocusId = registeredLayer.restoreFocusOnUnmount()
          ? this.restoreFocusForLayer(registeredLayer)
          : null;

        if (this.currentFocusId) {
          this.updateLastFocusedForNode(this.currentFocusId);
        }
      } else if (
        this.currentFocusId &&
        !this.isNodeInActiveLayer(this.currentFocusId)
      ) {
        this.currentFocusId = this.resolveFirstAvailableFocus();

        if (this.currentFocusId) {
          this.updateLastFocusedForNode(this.currentFocusId);
        }
      }

      this.tryResolvePendingRequestedFocus();
      this.notify();
    };
  }

  protected resolveInitialFocusInLayer(options: {
    layerId: string;
    rootRegionId: string | null;
    initialFocusId?: string;
    initialFocusRegionId?: string;
  }) {
    if (
      options.initialFocusId &&
      this.nodes.has(options.initialFocusId) &&
      this.isNodeActive(options.initialFocusId) &&
      this.isNodeInLayer(options.initialFocusId, options.layerId)
    ) {
      return options.initialFocusId;
    }

    if (
      options.initialFocusRegionId &&
      this.regions.has(options.initialFocusRegionId) &&
      this.isRegionInLayer(options.initialFocusRegionId, options.layerId)
    ) {
      return this.getEntryNodeForRegion(options.initialFocusRegionId, "right");
    }

    if (
      options.rootRegionId &&
      this.regions.has(options.rootRegionId) &&
      this.isRegionInLayer(options.rootRegionId, options.layerId)
    ) {
      return this.getBoundaryNodeInRegion(options.rootRegionId, "first");
    }

    return null;
  }
}
