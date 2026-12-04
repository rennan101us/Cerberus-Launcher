import { ROOT_NAVIGATION_LAYER_ID, type FocusLayer, type FocusLayerRecord, type FocusNode, type FocusOverrides, type FocusRegion, type NavigationNodeState } from "../navigation/navigation-types";
import { NavigationServiceLayer4 } from "./navigation.service-layer-4";

export class NavigationServiceLayer5 extends NavigationServiceLayer4 {
  public registerNavigationNode(
    node: Omit<
      FocusNode,
      "layerId" | "navigationState" | "navigationOverrides"
    > & {
      layerId?: string;
      navigationState?: NavigationNodeState;
      navigationOrder?: number;
      navigationOverrides?: FocusOverrides;
    }
  ) {
    const existingNode = this.nodes.get(node.id);

    if (existingNode) {
      throw new Error(`Focus node "${node.id}" is already registered.`);
    }

    const region = this.regions.get(node.regionId);
    const layerId = node.layerId ?? region?.layerId ?? ROOT_NAVIGATION_LAYER_ID;

    if (region && layerId !== region.layerId) {
      throw new Error(
        `Focus node "${node.id}" must share the same layer as its region "${node.regionId}".`
      );
    }

    this.nodes.set(node.id, {
      id: node.id,
      regionId: node.regionId,
      layerId,
      navigationState: node.navigationState ?? "active",
      navigationOrder: node.navigationOrder,
      navigationOverrides: node.navigationOverrides,
      getElement: node.getElement,
    });
    this.ensureRegionChildren(node.regionId);
    this.appendChildTarget(node.regionId, {
      type: "node",
      id: node.id,
    });

    const resolvedPendingInitialFocus =
      this.tryResolvePendingInitialFocus(layerId);
    const resolvedPendingRequestedFocus =
      this.tryResolvePendingRequestedFocus();

    if (
      !resolvedPendingInitialFocus &&
      !resolvedPendingRequestedFocus &&
      // An explicit focus request is still waiting for its node to appear;
      // a node registering meanwhile must not claim focus ahead of it.
      !this.pendingRequestedFocusId &&
      layerId === this.getActiveLayerId() &&
      this.isNodeActive(node.id) &&
      !this.hasValidCurrentFocus() &&
      !this.hasPendingInitialFocus(layerId)
    ) {
      const nextFocusId = this.resolveRecoveryFocus(node.regionId) ?? node.id;

      this.currentFocusId = nextFocusId;
      this.updateLastFocusedForNode(nextFocusId);
    }

    this.notify();

    return () => {
      const registeredNode = this.nodes.get(node.id);

      if (!registeredNode) return;

      this.nodes.delete(node.id);
      this.removeChildTarget(registeredNode.regionId, {
        type: "node",
        id: node.id,
      });

      if (this.currentFocusId === node.id) {
        this.currentFocusId =
          this.resolveRecoveryFocus(registeredNode.regionId) ??
          this.resolveFirstAvailableFocus();

        if (this.currentFocusId) {
          this.updateLastFocusedForNode(this.currentFocusId);
        }
      }

      this.tryResolvePendingRequestedFocus();
      this.notify();
    };
  }

  public updateNavigationNode(
    nodeId: string,
    updates: Partial<
      Pick<
        FocusNode,
        "navigationState" | "navigationOrder" | "navigationOverrides"
      >
    >
  ) {
    const registeredNode = this.nodes.get(nodeId);

    if (!registeredNode) return;

    const nextNavigationState =
      updates.navigationState ?? registeredNode.navigationState;
    const nextNavigationOrder =
      updates.navigationOrder ?? registeredNode.navigationOrder;
    const nextNavigationOverrides =
      updates.navigationOverrides ?? registeredNode.navigationOverrides;

    if (
      nextNavigationState === registeredNode.navigationState &&
      nextNavigationOrder === registeredNode.navigationOrder &&
      this.areFocusOverridesEqual(
        registeredNode.navigationOverrides,
        nextNavigationOverrides
      )
    ) {
      return;
    }

    this.nodes.set(nodeId, {
      ...registeredNode,
      navigationState: nextNavigationState,
      navigationOrder: nextNavigationOrder,
      navigationOverrides: nextNavigationOverrides,
    });

    this.sortRegionChildren(registeredNode.regionId);

    const resolvedPendingInitialFocus = this.tryResolvePendingInitialFocus(
      registeredNode.layerId
    );
    const resolvedPendingRequestedFocus =
      this.tryResolvePendingRequestedFocus();

    if (this.currentFocusId === nodeId && !this.isNodeActive(nodeId)) {
      this.currentFocusId =
        this.resolveRecoveryFocus(registeredNode.regionId) ??
        this.resolveFirstAvailableFocus();

      if (this.currentFocusId) {
        this.updateLastFocusedForNode(this.currentFocusId);
      }
    } else if (
      !resolvedPendingInitialFocus &&
      !resolvedPendingRequestedFocus &&
      !this.pendingRequestedFocusId &&
      this.isNodeActive(nodeId) &&
      registeredNode.layerId === this.getActiveLayerId() &&
      !this.hasValidCurrentFocus() &&
      !this.hasPendingInitialFocus(registeredNode.layerId)
    ) {
      const nextFocusId =
        this.resolveRecoveryFocus(registeredNode.regionId) ?? nodeId;

      this.currentFocusId = nextFocusId;
      this.updateLastFocusedForNode(nextFocusId);
    }

    this.notify();
  }

  public getCurrentFocusId(): string | null {
    return this.currentFocusId;
  }

  public getNode(id: string): FocusNode | null {
    return this.nodes.get(id) ?? null;
  }

  public getNodes(): FocusNode[] {
    return Array.from(this.nodes.values());
  }

  public getRegions(): FocusRegion[] {
    return Array.from(this.regions.values()).map((region) => ({
      id: region.id,
      parentRegionId: region.parentRegionId,
      orientation: region.orientation,
      layerId: region.layerId,
      navigationOrder: region.navigationOrder,
      navigationOverrides: region.navigationOverrides,
      autoScrollMode: region.autoScrollMode,
      getElement: region.getElement,
      getScrollAnchor: region.getScrollAnchor,
    }));
  }

  public getLayers(): FocusLayer[] {
    return this.layerStack
      .map((layerId) => this.layers.get(layerId))
      .filter((layer): layer is FocusLayerRecord => Boolean(layer))
      .map((layer) => ({
        id: layer.id,
        rootRegionId: layer.rootRegionId,
        openerFocusId: layer.openerFocusId,
        openerRegionId: layer.openerRegionId,
      }));
  }

  public clearFocus(): void {
    this.currentFocusId = null;
    this.notify();
  }

  public requestFocusWhenAvailable(id: string) {
    const focusedId = this.setFocus(id);

    if (focusedId) {
      this.pendingRequestedFocusId = null;
      return focusedId;
    }

    this.pendingRequestedFocusId = id;
    return null;
  }
}
