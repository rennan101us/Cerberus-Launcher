import { ROOT_NAVIGATION_LAYER_ID, type FocusDirection, type FocusOverrides, type FocusOverrideTarget, type FocusRegion, type FocusRegionRecord } from "../navigation/navigation-types";
import { NavigationServiceLayer3 } from "./navigation.service-layer-3";

export class NavigationServiceLayer4 extends NavigationServiceLayer3 {
  public registerRegion(
    region: Omit<FocusRegion, "layerId"> & {
      layerId?: string;
      isPersistent?: boolean;
    }
  ) {
    const existingRegion = this.regions.get(region.id);

    if (existingRegion) {
      throw new Error(`Focus region "${region.id}" is already registered.`);
    }

    const layerId = region.layerId ?? ROOT_NAVIGATION_LAYER_ID;

    if (region.parentRegionId) {
      const parentRegion = this.regions.get(region.parentRegionId);

      if (parentRegion && parentRegion.layerId !== layerId) {
        throw new Error(
          `Focus region "${region.id}" must share the same layer as its parent region "${region.parentRegionId}".`
        );
      }
    }

    const regionRecord: FocusRegionRecord = {
      ...region,
      parentRegionId: region.parentRegionId ?? null,
      layerId,
      navigationOrder: region.navigationOrder,
      navigationOverrides: region.navigationOverrides,
      isPersistent: Boolean(region.isPersistent),
    };

    this.regions.set(region.id, regionRecord);
    this.ensureRegionChildren(region.id);

    if (regionRecord.parentRegionId) {
      this.appendChildTarget(regionRecord.parentRegionId, {
        type: "region",
        id: regionRecord.id,
      });
    }

    this.reconcileLayerRootRegion(layerId);
    this.tryResolvePendingInitialFocus(layerId);
    this.tryResolvePendingRequestedFocus();

    if (
      this.currentFocusId &&
      this.isNodeWithinRegion(this.currentFocusId, region.id)
    ) {
      this.updateLastFocusedForNode(this.currentFocusId);
    }

    this.notify();

    return () => {
      const registeredRegion = this.regions.get(region.id);

      if (!registeredRegion) return;
      const shouldRecoverFocus =
        this.currentFocusId !== null &&
        this.isNodeWithinRegion(this.currentFocusId, region.id);

      if (registeredRegion.parentRegionId) {
        this.removeChildTarget(registeredRegion.parentRegionId, {
          type: "region",
          id: region.id,
        });
      }

      this.regions.delete(region.id);
      this.regionChildren.delete(region.id);
      this.reconcileLayerRootRegion(registeredRegion.layerId);
      this.tryResolvePendingInitialFocus(registeredRegion.layerId);
      this.tryResolvePendingRequestedFocus();

      if (!registeredRegion.isPersistent) {
        this.regionChildOrder.delete(region.id);
        this.regionChildOrderCounter.delete(region.id);
      }

      this.lastFocusedByRegionId.delete(region.id);

      if (shouldRecoverFocus) {
        this.currentFocusId =
          (registeredRegion.parentRegionId
            ? this.resolveRecoveryFocus(registeredRegion.parentRegionId)
            : null) ?? this.resolveFirstAvailableFocus();

        if (this.currentFocusId) {
          this.updateLastFocusedForNode(this.currentFocusId);
        }
      }

      this.notify();
    };
  }

  protected areFocusOverrideTargetsEqual(
    left?: FocusOverrideTarget,
    right?: FocusOverrideTarget
  ) {
    if (!left && !right) {
      return true;
    }

    if (!left || !right) {
      return false;
    }

    if (left.type !== right.type) {
      return false;
    }

    if (left.type === "item" && right.type === "item") {
      return left.itemId === right.itemId;
    }

    if (left.type === "region" && right.type === "region") {
      return (
        left.regionId === right.regionId &&
        left.entryDirection === right.entryDirection &&
        left.initialFocusId === right.initialFocusId &&
        left.preferRememberedFocus === right.preferRememberedFocus
      );
    }

    if (left.type === "block" && right.type === "block") {
      return true;
    }

    return false;
  }

  protected areFocusOverridesEqual(
    left?: FocusOverrides,
    right?: FocusOverrides
  ) {
    const directions: FocusDirection[] = ["up", "down", "left", "right"];

    return directions.every((direction) =>
      this.areFocusOverrideTargetsEqual(left?.[direction], right?.[direction])
    );
  }

  public updateRegion(
    regionId: string,
    updates: Partial<
      Pick<
        FocusRegion,
        | "navigationOverrides"
        | "navigationOrder"
        | "getElement"
        | "autoScrollMode"
        | "getScrollAnchor"
      >
    >
  ) {
    const registeredRegion = this.regions.get(regionId);

    if (!registeredRegion) return;

    const nextNavigationOverrides =
      updates.navigationOverrides ?? registeredRegion.navigationOverrides;
    const nextNavigationOrder =
      updates.navigationOrder ?? registeredRegion.navigationOrder;

    const nextGetElement = updates.getElement ?? registeredRegion.getElement;
    const nextAutoScrollMode =
      updates.autoScrollMode ?? registeredRegion.autoScrollMode;
    const nextGetScrollAnchor =
      updates.getScrollAnchor ?? registeredRegion.getScrollAnchor;

    if (
      this.areFocusOverridesEqual(
        registeredRegion.navigationOverrides,
        nextNavigationOverrides
      ) &&
      nextNavigationOrder === registeredRegion.navigationOrder &&
      nextGetElement === registeredRegion.getElement &&
      nextAutoScrollMode === registeredRegion.autoScrollMode &&
      nextGetScrollAnchor === registeredRegion.getScrollAnchor
    ) {
      return;
    }

    this.regions.set(regionId, {
      ...registeredRegion,
      navigationOrder: nextNavigationOrder,
      navigationOverrides: nextNavigationOverrides,
      autoScrollMode: nextAutoScrollMode,
      getElement: nextGetElement,
      getScrollAnchor: nextGetScrollAnchor,
    });

    if (registeredRegion.parentRegionId) {
      this.sortRegionChildren(registeredRegion.parentRegionId);
    }

    this.tryResolvePendingRequestedFocus();
    this.notify();
  }

  protected hasValidCurrentFocus() {
    return (
      this.currentFocusId !== null &&
      this.nodes.has(this.currentFocusId) &&
      this.isNodeActive(this.currentFocusId) &&
      this.isNodeInActiveLayer(this.currentFocusId)
    );
  }

  protected hasPendingInitialFocus(layerId: string) {
    return this.pendingInitialFocusByLayerId.has(layerId);
  }
}
