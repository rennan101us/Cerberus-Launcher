export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MiniPlayerPlacement {
  x: number;
  y: number;
  openDown: boolean;
  cerberusSide: "left" | "right";
  panelAlign: "left" | "right";
  snappedEdge: {
    left: boolean;
    right: boolean;
    top: boolean;
    bottom: boolean;
  };
}

export const MINI_SNAP_THRESHOLD = 28;
export const MINI_EDGE_MARGIN = 10;

export function computeMiniPlayerPlacement(
  bounds: Rect,
  workArea: Rect,
  miniW: number,
  miniH: number
): MiniPlayerPlacement {
  const minX = workArea.x + MINI_EDGE_MARGIN;
  const maxX = Math.max(minX, workArea.x + workArea.width - miniW - MINI_EDGE_MARGIN);
  const minY = workArea.y + MINI_EDGE_MARGIN;
  const maxY = Math.max(minY, workArea.y + workArea.height - miniH - MINI_EDGE_MARGIN);

  let x = Math.max(minX, Math.min(bounds.x, maxX));
  let y = Math.max(minY, Math.min(bounds.y, maxY));

  const snappedEdge = {
    left: false,
    right: false,
    top: false,
    bottom: false,
  };

  if (Math.abs(x - minX) <= MINI_SNAP_THRESHOLD) {
    x = minX;
    snappedEdge.left = true;
  } else if (Math.abs(x - maxX) <= MINI_SNAP_THRESHOLD) {
    x = maxX;
    snappedEdge.right = true;
  }

  if (Math.abs(y - minY) <= MINI_SNAP_THRESHOLD) {
    y = minY;
    snappedEdge.top = true;
  } else if (Math.abs(y - maxY) <= MINI_SNAP_THRESHOLD) {
    y = maxY;
    snappedEdge.bottom = true;
  }

  const pillCenterX = x + miniW / 2;
  const pillCenterY = y + miniH - 36;
  const openDown = snappedEdge.top || pillCenterY < workArea.y + workArea.height * 0.42;
  const cerberusSide: "left" | "right" =
    snappedEdge.right || pillCenterX > workArea.x + workArea.width / 2
      ? "right"
      : "left";
  const panelAlign: "left" | "right" =
    cerberusSide === "right" ? "left" : "right";

  return {
    x: Math.round(x),
    y: Math.round(y),
    openDown,
    cerberusSide,
    panelAlign,
    snappedEdge,
  };
}
