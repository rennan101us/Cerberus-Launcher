import { useEffect, useState } from "react";
import type { FocusOverrides } from "../../services";
import {
  CATALOGUE_CLEAR_FILTERS_ID,
  CATALOGUE_FILTERS_BUTTON_ID,
  CATALOGUE_GRID_REGION_ID,
  CATALOGUE_HEADER_CONTROLS_REGION_ID,
  CATALOGUE_HIDDEN_FILTERS_BUTTON_ID,
  CATALOGUE_LAYOUT_TOGGLE_BUTTON_ID,
  CATALOGUE_MODE_CLASSICS_ID,
  CATALOGUE_MODE_MODERN_ID,
  CATALOGUE_SORT_SELECT_ID,
  isCatalogueActiveFilterChipFocusId,
} from "./navigation";
import {
  getActivePositionsInRegion,
  getCatalogueFocusPosition,
  getClosestPositionInDirection,
} from "./navigation-geometry";

const CATALOGUE_CONTENT_GRID_REGION_IDS = [
  CATALOGUE_GRID_REGION_ID,
  "catalogue-pc-port-grid",
  "catalogue-macos-grid",
  "catalogue-switch1-grid",
  "catalogue-switch2-grid",
  "catalogue-blood-wine-grid",
];

export function useCatalogueHeaderNavigation(
  itemIds: string[],
  activeGridRegionId?: string
) {
  const [overridesByItemId, setOverridesByItemId] = useState<
    Record<string, FocusOverrides>
  >({});
  const itemIdsKey = itemIds.join("\u0000");

  useEffect(() => {
    const ids = itemIdsKey ? itemIdsKey.split("\u0000") : [];
    let animationFrameId = 0;

    const computeOverrides = () => {
      const positions = ids
        .map((id) => getCatalogueFocusPosition(id))
        .filter((position) => !!position);
      const positionsById = Object.fromEntries(
        positions.map((position) => [position.id, position])
      );
      const chipIds = ids.filter((id) =>
        isCatalogueActiveFilterChipFocusId(id)
      );
      const chipSequenceIds = [
        ...chipIds,
        ...(ids.includes(CATALOGUE_HIDDEN_FILTERS_BUTTON_ID)
          ? [CATALOGUE_HIDDEN_FILTERS_BUTTON_ID]
          : []),
        ...(ids.includes(CATALOGUE_CLEAR_FILTERS_ID)
          ? [CATALOGUE_CLEAR_FILTERS_ID]
          : []),
      ];
      const chipSequencePositions = chipSequenceIds
        .map((id) => positionsById[id])
        .filter(
          (position): position is NonNullable<typeof position> => !!position
        );
      const preferredRegions = activeGridRegionId
        ? [
            activeGridRegionId,
            ...CATALOGUE_CONTENT_GRID_REGION_IDS.filter(
              (r) => r !== activeGridRegionId
            ),
          ]
        : CATALOGUE_CONTENT_GRID_REGION_IDS;
      const gridPositions =
        preferredRegions
          .map((regionId) => getActivePositionsInRegion(regionId))
          .find((list) => list.length > 0) ?? [];
      const fallbackGridDown = activeGridRegionId
        ? ({
            type: "region",
            regionId: activeGridRegionId,
            entryDirection: "down",
          } as const)
        : ({ type: "block" } as const);
      const nextOverrides: Record<string, FocusOverrides> = {};

      positions.forEach((position) => {
        const leftPosition = getClosestPositionInDirection(
          position,
          positions,
          "left"
        );
        const rightPosition = getClosestPositionInDirection(
          position,
          positions,
          "right"
        );
        const gridPosition = getClosestPositionInDirection(
          position,
          gridPositions,
          "down"
        );
        const isModeTab =
          position.id === CATALOGUE_MODE_MODERN_ID ||
          position.id === "catalogue-mode-pc-port" ||
          position.id === "catalogue-mode-macos" ||
          position.id === "catalogue-mode-switch1" ||
          position.id === "catalogue-mode-switch2" ||
          position.id === CATALOGUE_MODE_CLASSICS_ID ||
          position.id === "catalogue-mode-other";
        const chipSequenceIndex = chipSequenceIds.indexOf(position.id);
        const isChipSequenceItem = chipSequenceIndex >= 0;

        if (
          position.id === CATALOGUE_FILTERS_BUTTON_ID ||
          position.id === CATALOGUE_LAYOUT_TOGGLE_BUTTON_ID ||
          position.id === CATALOGUE_SORT_SELECT_ID
        ) {
          const controlIds = [
            CATALOGUE_FILTERS_BUTTON_ID,
            CATALOGUE_LAYOUT_TOGGLE_BUTTON_ID,
            CATALOGUE_SORT_SELECT_ID,
          ].filter((id) => Boolean(positionsById[id]));
          const controlIndex = controlIds.indexOf(position.id);
          const prevControlId =
            controlIndex > 0 ? controlIds[controlIndex - 1] : null;
          const nextControlId =
            controlIndex >= 0 && controlIndex < controlIds.length - 1
              ? controlIds[controlIndex + 1]
              : null;
          const firstChipId = chipSequencePositions[0]?.id ?? null;

          nextOverrides[position.id] = {
            left: prevControlId
              ? { type: "item", itemId: prevControlId }
              : { type: "block" },
            right: nextControlId
              ? { type: "item", itemId: nextControlId }
              : { type: "block" },
            up: { type: "block" },
            down: firstChipId
              ? { type: "item", itemId: firstChipId }
              : gridPosition
                ? { type: "item", itemId: gridPosition.id }
                : fallbackGridDown,
          };
          return;
        }

        if (isChipSequenceItem) {
          const upPosition = getClosestPositionInDirection(
            position,
            chipSequencePositions,
            "up"
          );
          const downPosition = getClosestPositionInDirection(
            position,
            chipSequencePositions,
            "down"
          );
          const previousChipSequenceId =
            chipSequenceIds[chipSequenceIndex - 1] ?? null;
          const nextChipSequenceId = chipSequenceIds[chipSequenceIndex + 1];

          nextOverrides[position.id] = {
            left: previousChipSequenceId
              ? { type: "item", itemId: previousChipSequenceId }
              : leftPosition
                ? { type: "item", itemId: leftPosition.id }
                : { type: "block" },
            right: nextChipSequenceId
              ? { type: "item", itemId: nextChipSequenceId }
              : {
                  type: "item",
                  itemId: CATALOGUE_MODE_MODERN_ID,
                },
            up: upPosition
              ? { type: "item", itemId: upPosition.id }
              : { type: "block" },
            down: downPosition
              ? { type: "item", itemId: downPosition.id }
              : gridPosition
                ? { type: "item", itemId: gridPosition.id }
                : fallbackGridDown,
          };
          return;
        }

        if (isModeTab) {
          nextOverrides[position.id] = {
            left: leftPosition
              ? { type: "item", itemId: leftPosition.id }
              : { type: "block" },
            right: rightPosition
              ? { type: "item", itemId: rightPosition.id }
              : { type: "block" },
            up: { type: "block" },
            down: gridPosition
              ? { type: "item", itemId: gridPosition.id }
              : fallbackGridDown,
          };
          return;
        }

        const upPosition = getClosestPositionInDirection(
          position,
          chipSequencePositions,
          "up"
        );
        const downPosition = getClosestPositionInDirection(
          position,
          chipSequencePositions,
          "down"
        );
        nextOverrides[position.id] = {
          left: leftPosition
            ? { type: "item", itemId: leftPosition.id }
            : { type: "block" },
          right: rightPosition
            ? { type: "item", itemId: rightPosition.id }
            : { type: "block" },
          up: upPosition
            ? { type: "item", itemId: upPosition.id }
            : { type: "block" },
          down: downPosition
            ? { type: "item", itemId: downPosition.id }
            : gridPosition
              ? { type: "item", itemId: gridPosition.id }
              : { type: "block" },
        };
      });

      setOverridesByItemId(nextOverrides);
    };

    const scheduleCompute = () => {
      globalThis.cancelAnimationFrame(animationFrameId);
      animationFrameId = globalThis.requestAnimationFrame(computeOverrides);
    };

    scheduleCompute();
    globalThis.addEventListener("resize", scheduleCompute);
    const resizeObserver = new ResizeObserver(scheduleCompute);
    const mutationObserver = new MutationObserver(scheduleCompute);

    const observedElements = new Set<HTMLElement>();
    [
      CATALOGUE_HEADER_CONTROLS_REGION_ID,
      ...CATALOGUE_CONTENT_GRID_REGION_IDS,
    ].forEach((regionId) => {
      const element = globalThis.document.querySelector(
        `[data-focus-region-id="${regionId}"]`
      );
      if (element instanceof HTMLElement) {
        observedElements.add(element);
      }
    });

    const contentRoot = globalThis.document.querySelector(".catalogue-content");
    if (contentRoot instanceof HTMLElement) {
      observedElements.add(contentRoot);
    }

    observedElements.forEach((element) => {
      resizeObserver.observe(element);
      mutationObserver.observe(element, {
        childList: true,
        subtree: true,
      });
    });

    ids.forEach((id) => {
      const itemElement = globalThis.document.getElementById(id);

      if (itemElement) {
        resizeObserver.observe(itemElement);
      }
    });

    return () => {
      globalThis.cancelAnimationFrame(animationFrameId);
      globalThis.removeEventListener("resize", scheduleCompute);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [itemIdsKey, activeGridRegionId]);

  return overridesByItemId;
}
