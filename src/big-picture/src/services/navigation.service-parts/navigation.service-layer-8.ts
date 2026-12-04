import { type FocusDirection, type FocusOrientation } from "../navigation/navigation-types";
import { NavigationServiceLayer7 } from "./navigation.service-layer-7";

export class NavigationServiceLayer8 extends NavigationServiceLayer7 {
  protected getGridCandidateScore(
    currentRect: DOMRect,
    candidateRect: DOMRect,
    direction: FocusDirection
  ) {
    switch (direction) {
      case "left": {
        const primary = currentRect.left - candidateRect.right;

        if (primary < 0) return null;

        return {
          overlap: this.getAxisOverlap(
            currentRect.top,
            currentRect.bottom,
            candidateRect.top,
            candidateRect.bottom
          ),
          primary,
          cross: Math.abs(
            this.getRectCenter(currentRect).y -
              this.getRectCenter(candidateRect).y
          ),
        };
      }
      case "right": {
        const primary = candidateRect.left - currentRect.right;

        if (primary < 0) return null;

        return {
          overlap: this.getAxisOverlap(
            currentRect.top,
            currentRect.bottom,
            candidateRect.top,
            candidateRect.bottom
          ),
          primary,
          cross: Math.abs(
            this.getRectCenter(currentRect).y -
              this.getRectCenter(candidateRect).y
          ),
        };
      }
      case "up": {
        const primary = currentRect.top - candidateRect.bottom;

        if (primary < 0) return null;

        return {
          overlap: this.getAxisOverlap(
            currentRect.left,
            currentRect.right,
            candidateRect.left,
            candidateRect.right
          ),
          primary,
          cross: Math.abs(
            this.getRectCenter(currentRect).x -
              this.getRectCenter(candidateRect).x
          ),
        };
      }
      case "down": {
        const primary = candidateRect.top - currentRect.bottom;

        if (primary < 0) return null;

        return {
          overlap: this.getAxisOverlap(
            currentRect.left,
            currentRect.right,
            candidateRect.left,
            candidateRect.right
          ),
          primary,
          cross: Math.abs(
            this.getRectCenter(currentRect).x -
              this.getRectCenter(candidateRect).x
          ),
        };
      }
    }
  }

  protected getNextNodeInGridRegion(
    regionId: string,
    currentNodeId: string,
    direction: FocusDirection
  ): string | null {
    const children = this.regionChildren.get(regionId) ?? [];
    const currentTarget = this.getDirectChildTargetForNode(
      regionId,
      currentNodeId
    );

    if (!currentTarget) return null;

    const currentRect = this.getTargetRect(currentTarget);

    if (!currentRect) return null;

    const candidates = children
      .filter(
        (child) =>
          !(child.type === currentTarget.type && child.id === currentTarget.id)
      )
      .map((child) => {
        const nodeId = this.resolveTargetToNode(child, direction);
        const rect = this.getTargetRect(child);

        if (!nodeId || !rect) {
          return null;
        }

        return {
          nodeId,
          rect,
          score: this.getGridCandidateScore(currentRect, rect, direction),
        };
      })
      .filter(
        (
          candidate
        ): candidate is {
          nodeId: string;
          rect: DOMRect;
          score: { overlap: number; primary: number; cross: number };
        } => candidate !== null && candidate.score !== null
      )
      .sort((a, b) => {
        if (a.score.overlap !== b.score.overlap) {
          return b.score.overlap - a.score.overlap;
        }

        if (a.score.primary !== b.score.primary) {
          return a.score.primary - b.score.primary;
        }

        return a.score.cross - b.score.cross;
      });

    return candidates[0]?.nodeId ?? null;
  }

  protected doesDirectionMatchOrientation(
    direction: FocusDirection,
    orientation: FocusOrientation
  ) {
    const isVerticalDirection = direction === "up" || direction === "down";

    return isVerticalDirection
      ? orientation === "vertical"
      : orientation === "horizontal";
  }

  protected getDirectionStep(direction: FocusDirection) {
    return direction === "up" || direction === "left" ? -1 : 1;
  }

  protected getNextNodeInRegion(
    regionId: string,
    currentNodeId: string,
    direction: FocusDirection
  ): string | null {
    const region = this.regions.get(regionId);

    if (!region) return null;
    if (region.layerId !== this.getActiveLayerId()) return null;

    if (region.orientation === "grid") {
      return this.getNextNodeInGridRegion(regionId, currentNodeId, direction);
    }

    if (!this.doesDirectionMatchOrientation(direction, region.orientation)) {
      return null;
    }

    const children = this.regionChildren.get(regionId) ?? [];
    const currentTarget = this.getDirectChildTargetForNode(
      regionId,
      currentNodeId
    );

    if (!currentTarget) return null;

    const currentIndex = children.findIndex(
      (child) =>
        child.type === currentTarget.type && child.id === currentTarget.id
    );

    if (currentIndex === -1) return null;

    const step = this.getDirectionStep(direction);

    for (
      let index = currentIndex + step;
      index >= 0 && index < children.length;
      index += step
    ) {
      const candidateNodeId = this.resolveTargetToNode(
        children[index],
        direction
      );

      if (candidateNodeId) {
        return candidateNodeId;
      }
    }

    return null;
  }
}
