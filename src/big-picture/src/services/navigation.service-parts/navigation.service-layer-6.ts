import { type FocusDirection, type FocusOverrideTarget, type SetFocusRegionOptions } from "../navigation/navigation-types";
import { NavigationServiceLayer5 } from "./navigation.service-layer-5";

export class NavigationServiceLayer6 extends NavigationServiceLayer5 {
  public setFocusRegion(
    regionId: string,
    entryDirection: FocusDirection = "right",
    options: SetFocusRegionOptions = {}
  ) {
    const region = this.regions.get(regionId);

    if (!region) return null;

    if (!this.isRegionInActiveLayer(regionId)) {
      return null;
    }

    if (
      options.preferRememberedFocus !== false &&
      this.currentFocusId !== null &&
      this.isNodeWithinRegion(this.currentFocusId, regionId)
    ) {
      return this.currentFocusId;
    }

    const nextNodeId = this.getEntryNodeForRegion(
      regionId,
      entryDirection,
      options
    );

    if (!nextNodeId) return null;

    return this.setFocus(nextNodeId);
  }

  protected ensureCurrentFocus() {
    if (this.hasValidCurrentFocus()) return true;

    this.currentFocusId = this.resolveFirstAvailableFocus();

    if (this.currentFocusId) {
      this.updateLastFocusedForNode(this.currentFocusId);
      this.notify();
      return true;
    }

    return false;
  }

  protected resolveItemOverrideTarget(itemId: string): string | null {
    if (!this.nodes.has(itemId)) {
      return null;
    }

    if (!this.isNodeInActiveLayer(itemId)) {
      return null;
    }

    if (!this.isNodeActive(itemId)) {
      return null;
    }

    return itemId;
  }

  protected resolveRegionOverrideTarget(
    regionId: string,
    direction: FocusDirection,
    options: SetFocusRegionOptions = {}
  ): string | null {
    if (!this.regions.has(regionId)) {
      return null;
    }

    if (!this.isRegionInActiveLayer(regionId)) {
      return null;
    }

    return this.getEntryNodeForRegion(regionId, direction, options);
  }

  protected resolveOverrideTargetToNode(
    target: FocusOverrideTarget,
    direction: FocusDirection
  ): string | null {
    if (target.type === "item") {
      return this.resolveItemOverrideTarget(target.itemId);
    }

    if (target.type === "block") {
      return null;
    }

    return this.resolveRegionOverrideTarget(
      target.regionId,
      target.entryDirection ?? direction,
      {
        initialFocusId: target.initialFocusId,
        preferRememberedFocus: target.preferRememberedFocus,
      }
    );
  }

  protected getOverrideFailureReason(
    target: FocusOverrideTarget,
    direction: FocusDirection
  ) {
    if (target.type === "block") {
      return "direction is explicitly blocked";
    }

    if (target.type === "item") {
      if (!this.nodes.has(target.itemId)) {
        return `item target "${target.itemId}" is not registered`;
      }

      if (!this.isNodeInActiveLayer(target.itemId)) {
        return `item target "${target.itemId}" is outside the active layer`;
      }

      if (!this.isNodeActive(target.itemId)) {
        return `item target "${target.itemId}" is not active`;
      }

      return `item target "${target.itemId}" could not be focused`;
    }

    if (!this.regions.has(target.regionId)) {
      return `region target "${target.regionId}" is not registered`;
    }

    if (!this.isRegionInActiveLayer(target.regionId)) {
      return `region target "${target.regionId}" is outside the active layer`;
    }

    const resolvedNodeId = this.getEntryNodeForRegion(
      target.regionId,
      target.entryDirection ?? direction,
      {
        initialFocusId: target.initialFocusId,
        preferRememberedFocus: target.preferRememberedFocus,
      }
    );

    if (!resolvedNodeId) {
      return `region target "${target.regionId}" has no active entry node`;
    }

    return `region target "${target.regionId}" could not be focused`;
  }

  protected getActiveNodeIdsWithinRegion(regionId: string) {
    return Array.from(this.nodes.values())
      .filter(
        (node) =>
          this.isNodeActive(node.id) &&
          this.isNodeInActiveLayer(node.id) &&
          this.isNodeWithinRegion(node.id, regionId)
      )
      .map((node) => node.id);
  }

  protected getOverrideTargetDebugInfo(
    target: FocusOverrideTarget,
    direction: FocusDirection,
    resolvedNodeId: string | null
  ) {
    if (target.type === "item") {
      return {
        type: "item",
        itemId: target.itemId,
        itemExists: this.nodes.has(target.itemId),
        itemActive: this.isNodeActive(target.itemId),
        itemInActiveLayer: this.isNodeInActiveLayer(target.itemId),
        resolvedNodeId,
        failureReason: resolvedNodeId
          ? null
          : this.getOverrideFailureReason(target, direction),
      };
    }

    if (target.type === "region") {
      const entryDirection = target.entryDirection ?? direction;

      return {
        type: "region",
        regionId: target.regionId,
        entryDirection,
        regionExists: this.regions.has(target.regionId),
        regionInActiveLayer: this.isRegionInActiveLayer(target.regionId),
        rememberedNodeId:
          this.lastFocusedByRegionId.get(target.regionId) ?? null,
        activeNodeIds: this.getActiveNodeIdsWithinRegion(target.regionId),
        resolvedNodeId,
        failureReason: resolvedNodeId
          ? null
          : this.getOverrideFailureReason(target, direction),
      };
    }

    return {
      type: "block",
      resolvedNodeId,
      failureReason: this.getOverrideFailureReason(target, direction),
    };
  }
}
