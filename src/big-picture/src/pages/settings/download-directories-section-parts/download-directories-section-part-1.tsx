import { MAX_DOWNLOAD_DIRECTORIES } from "@shared";
import { getItemFocusTarget } from "../../../helpers";
import type { FocusOverrides } from "../../../services";
import { SETTINGS_SIDEBAR_RETURN_TARGET, DOWNLOAD_DIRECTORIES_DEFAULT_SELECT_ID } from "../settings-navigation";

export interface DownloadDirectoriesSectionProps {
  className?: string;
}

export interface DownloadDirectory {
  title: string;
  path: string;
  freeBytes: number | null;
  totalBytes: number | null;
  isSelected: boolean;
  canRemove: boolean;
}

export interface DirectoryMenuState {
  path: string;
  title: string;
  visible: boolean;
  position: { x: number; y: number };
  restoreFocusId: string | null;
}

export interface DirectoryGridSlot {
  index: number;
  startColumn: number;
  endColumn: number;
}

export const DOWNLOAD_DIRECTORIES_REGION_ID = "download-directories-region";

export const DOWNLOAD_DIRECTORIES_CONTROLS_REGION_ID =
  "download-directories-controls-region";

export const DOWNLOAD_DIRECTORIES_DISKS_REGION_ID =
  "download-directories-disks-region";

export const DOWNLOAD_DIRECTORIES_ADD_BUTTON_ID = "download-directories-add-button";

export function getDirectoryCardFocusId(path: string) {
  return `download-directories-${path.replaceAll(/[^a-z0-9_-]/gi, "-").toLowerCase()}`;
}

export function getDirectoryGridRows(
  directoryCount: number
): Array<Array<DirectoryGridSlot>> {
  switch (Math.min(directoryCount, MAX_DOWNLOAD_DIRECTORIES)) {
    case 1:
      return [[{ index: 0, startColumn: 1, endColumn: 6 }]];
    case 2:
      return [
        [
          { index: 0, startColumn: 1, endColumn: 3 },
          { index: 1, startColumn: 4, endColumn: 6 },
        ],
      ];
    case 3:
      return [
        [
          { index: 0, startColumn: 1, endColumn: 2 },
          { index: 1, startColumn: 3, endColumn: 4 },
          { index: 2, startColumn: 5, endColumn: 6 },
        ],
      ];
    case 4:
      return [
        [
          { index: 0, startColumn: 1, endColumn: 3 },
          { index: 1, startColumn: 4, endColumn: 6 },
        ],
        [
          { index: 2, startColumn: 1, endColumn: 3 },
          { index: 3, startColumn: 4, endColumn: 6 },
        ],
      ];
    case 5:
      return [
        [
          { index: 0, startColumn: 1, endColumn: 2 },
          { index: 1, startColumn: 3, endColumn: 4 },
          { index: 2, startColumn: 5, endColumn: 6 },
        ],
        [
          { index: 3, startColumn: 1, endColumn: 3 },
          { index: 4, startColumn: 4, endColumn: 6 },
        ],
      ];
    default:
      return [];
  }
}

export function getDirectoryCardControlUpTargetId(
  directoryCount: number,
  index: number
): string {
  if (directoryCount <= 1) {
    return DOWNLOAD_DIRECTORIES_DEFAULT_SELECT_ID;
  }

  if (directoryCount === 2) {
    return index === 0
      ? DOWNLOAD_DIRECTORIES_DEFAULT_SELECT_ID
      : DOWNLOAD_DIRECTORIES_ADD_BUTTON_ID;
  }

  return index === 2
    ? DOWNLOAD_DIRECTORIES_ADD_BUTTON_ID
    : DOWNLOAD_DIRECTORIES_DEFAULT_SELECT_ID;
}

export function getGridColumnOverlap(
  left: DirectoryGridSlot,
  right: DirectoryGridSlot
) {
  return Math.max(
    0,
    Math.min(left.endColumn, right.endColumn) -
      Math.max(left.startColumn, right.startColumn) +
      1
  );
}

export function getGridColumnCenter(slot: DirectoryGridSlot) {
  return (slot.startColumn + slot.endColumn) / 2;
}

export function getClosestVerticalNeighbor(
  currentSlot: DirectoryGridSlot,
  candidateRow: Array<DirectoryGridSlot>
) {
  return candidateRow
    .map((candidateSlot) => ({
      candidateSlot,
      overlap: getGridColumnOverlap(currentSlot, candidateSlot),
      centerDistance: Math.abs(
        getGridColumnCenter(currentSlot) - getGridColumnCenter(candidateSlot)
      ),
    }))
    .sort((left, right) => {
      if (left.overlap !== right.overlap) {
        return right.overlap - left.overlap;
      }

      if (left.centerDistance !== right.centerDistance) {
        return left.centerDistance - right.centerDistance;
      }

      return left.candidateSlot.index - right.candidateSlot.index;
    })[0]?.candidateSlot;
}

export function getDirectoryCardNavigationOverrides(
  directoryCount: number,
  index: number,
  focusIds: Array<string>
): FocusOverrides | undefined {
  const rows = getDirectoryGridRows(directoryCount);

  if (rows.length === 0) {
    return undefined;
  }

  const rowIndex = rows.findIndex((row) =>
    row.some((slot) => slot.index === index)
  );

  if (rowIndex === -1) {
    return undefined;
  }

  const row = rows[rowIndex];
  const slotIndex = row.findIndex((slot) => slot.index === index);
  const slot = row[slotIndex];

  if (!slot) {
    return undefined;
  }

  const previousSlot = slotIndex > 0 ? row[slotIndex - 1] : null;
  const nextSlot = slotIndex < row.length - 1 ? row[slotIndex + 1] : null;
  const rowAbove = rowIndex > 0 ? rows[rowIndex - 1] : null;
  const rowBelow = rowIndex < rows.length - 1 ? rows[rowIndex + 1] : null;
  const aboveSlot = rowAbove
    ? getClosestVerticalNeighbor(slot, rowAbove)
    : null;
  const belowSlot = rowBelow
    ? getClosestVerticalNeighbor(slot, rowBelow)
    : null;
  const blockTarget = { type: "block" as const };

  let leftTarget: FocusOverrides["left"];
  if (previousSlot) {
    leftTarget = getItemFocusTarget(focusIds[previousSlot.index]);
  } else if (index === 0) {
    leftTarget = SETTINGS_SIDEBAR_RETURN_TARGET;
  } else {
    leftTarget = blockTarget;
  }

  let rightTarget: FocusOverrides["right"];
  if (nextSlot) {
    rightTarget = getItemFocusTarget(focusIds[nextSlot.index]);
  } else {
    rightTarget = blockTarget;
  }

  let upTarget: FocusOverrides["up"];
  if (aboveSlot) {
    upTarget = getItemFocusTarget(focusIds[aboveSlot.index]);
  } else {
    upTarget = getItemFocusTarget(
      getDirectoryCardControlUpTargetId(directoryCount, index)
    );
  }

  let downTarget: FocusOverrides["down"];
  if (belowSlot) {
    downTarget = getItemFocusTarget(focusIds[belowSlot.index]);
  } else {
    downTarget = undefined;
  }

  return {
    left: leftTarget,
    right: rightTarget,
    up: upTarget,
    down: downTarget,
  };
}

export function buildDirectoryMenuPosition(target: HTMLElement) {
  const rect = target.getBoundingClientRect();

  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}
