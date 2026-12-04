import { type FocusTarget, type PendingInitialFocusRequest } from "../navigation/navigation-types";
import { NavigationServiceLayer2 } from "./navigation.service-layer-2";

export class NavigationServiceLayer3 extends NavigationServiceLayer2 {
  protected resolvePendingInitialFocusRequest(
    request: PendingInitialFocusRequest
  ) {
    const layer = this.layers.get(request.layerId);

    if (!layer) return null;

    return this.resolveInitialFocusInLayer({
      layerId: request.layerId,
      rootRegionId: layer.rootRegionId,
      initialFocusId: request.initialFocusId,
      initialFocusRegionId: request.initialFocusRegionId,
    });
  }

  public focusInitialInLayer(options: {
    layerId: string;
    initialFocusId?: string;
    initialFocusRegionId?: string;
  }) {
    const layer = this.layers.get(options.layerId);

    if (!layer) return null;

    const request: PendingInitialFocusRequest = {
      layerId: options.layerId,
      initialFocusId: options.initialFocusId,
      initialFocusRegionId: options.initialFocusRegionId,
    };

    const initialFocusId = this.resolvePendingInitialFocusRequest(request);

    if (!initialFocusId) {
      this.pendingInitialFocusByLayerId.set(options.layerId, request);
      return null;
    }

    this.pendingInitialFocusByLayerId.delete(options.layerId);
    this.setFocus(initialFocusId);
    return initialFocusId;
  }

  protected ensureRegionChildren(regionId: string) {
    if (!this.regionChildren.has(regionId)) {
      this.regionChildren.set(regionId, []);
    }

    if (!this.regionChildOrder.has(regionId)) {
      this.regionChildOrder.set(regionId, new Map());
    }

    if (!this.regionChildOrderCounter.has(regionId)) {
      this.regionChildOrderCounter.set(regionId, 0);
    }
  }

  protected getTargetKey(target: FocusTarget) {
    return `${target.type}:${target.id}`;
  }

  protected getNavigationOrderForTarget(target: FocusTarget) {
    if (target.type === "node") {
      return this.nodes.get(target.id)?.navigationOrder;
    }

    return this.regions.get(target.id)?.navigationOrder;
  }

  protected getHistoricalOrderForTarget(regionId: string, target: FocusTarget) {
    return (
      this.regionChildOrder.get(regionId)?.get(this.getTargetKey(target)) ?? 0
    );
  }

  protected sortRegionChildren(regionId: string) {
    const children = this.regionChildren.get(regionId);

    if (!children) return;

    children.sort((left, right) => {
      const leftNavigationOrder = this.getNavigationOrderForTarget(left);
      const rightNavigationOrder = this.getNavigationOrderForTarget(right);

      if (
        leftNavigationOrder != null &&
        rightNavigationOrder != null &&
        leftNavigationOrder !== rightNavigationOrder
      ) {
        return leftNavigationOrder - rightNavigationOrder;
      }

      if (leftNavigationOrder != null && rightNavigationOrder == null) {
        return -1;
      }

      if (leftNavigationOrder == null && rightNavigationOrder != null) {
        return 1;
      }

      return (
        this.getHistoricalOrderForTarget(regionId, left) -
        this.getHistoricalOrderForTarget(regionId, right)
      );
    });
  }

  protected appendChildTarget(regionId: string, target: FocusTarget) {
    this.ensureRegionChildren(regionId);

    const children = this.regionChildren.get(regionId);
    const childOrder = this.regionChildOrder.get(regionId);

    if (!children || !childOrder) return;

    const alreadyRegistered = children.some(
      (child) => child.type === target.type && child.id === target.id
    );

    if (alreadyRegistered) return;

    const targetKey = this.getTargetKey(target);

    if (!childOrder.has(targetKey)) {
      const nextOrder = this.regionChildOrderCounter.get(regionId) ?? 0;

      childOrder.set(targetKey, nextOrder);
      this.regionChildOrderCounter.set(regionId, nextOrder + 1);
    }

    children.push(target);
    this.sortRegionChildren(regionId);
  }

  protected tryResolvePendingInitialFocus(layerId: string) {
    if (layerId !== this.getActiveLayerId()) {
      return false;
    }

    const request = this.pendingInitialFocusByLayerId.get(layerId);

    if (!request) return false;

    const nextFocusId = this.resolvePendingInitialFocusRequest(request);

    if (!nextFocusId) return false;

    this.pendingInitialFocusByLayerId.delete(layerId);
    this.setFocus(nextFocusId);
    return true;
  }

  protected removeChildTarget(regionId: string, target: FocusTarget) {
    const children = this.regionChildren.get(regionId);
    const childOrder = this.regionChildOrder.get(regionId);

    if (!children) return;

    const nextChildren = children.filter(
      (child) => !(child.type === target.type && child.id === target.id)
    );

    this.regionChildren.set(regionId, nextChildren);

    childOrder?.delete(this.getTargetKey(target));
  }

  protected resolveRecoveryFocus(regionId: string): string | null {
    let currentRegionId: string | null = regionId;

    while (currentRegionId) {
      const region = this.regions.get(currentRegionId);

      if (region?.layerId !== this.getActiveLayerId()) {
        return null;
      }

      const recoveryNodeId = this.getBoundaryNodeInRegion(
        currentRegionId,
        "first"
      );

      if (recoveryNodeId) {
        return recoveryNodeId;
      }

      currentRegionId = region.parentRegionId ?? null;
    }

    return null;
  }
}
