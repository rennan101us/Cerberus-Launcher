import { useCallback } from "react";
import { useNavigationActions, useNavigationScreenActions } from "../../../hooks";
import { useNavigationStore } from "../../../stores";
import { type CatalogueFilterListItem } from "../filter-list";
import type { SelectedCatalogueFilterItem, CatalogueFiltersModalListHandle } from "./filters-modal-part-1";

export function useCatalogueFiltersModalNavigation({
  visible,
  searchFocusId,
  items,
  selectedItems,
  focusItem,
  focusItemCentered,
  focusLastMainItem,
  focusLastSelectedItem,
}: {
  visible: boolean;
  searchFocusId: string;
  items: CatalogueFilterListItem[];
  selectedItems: SelectedCatalogueFilterItem[];
  focusItem: CatalogueFiltersModalListHandle["focusItem"];
  focusItemCentered: CatalogueFiltersModalListHandle["focusItemCentered"];
  focusLastMainItem: () => void;
  focusLastSelectedItem: () => void;
}) {
  const currentFocusId = useNavigationStore((state) => state.currentFocusId);
  const { moveFocus, setFocus } = useNavigationActions();

  const currentItemIndex = items.findIndex(
    (item) => item.focusId === currentFocusId
  );
  const currentSelectedIndex = selectedItems.findIndex(
    (item) => item.focusId === currentFocusId
  );
  const hasSearchFocus = currentFocusId === searchFocusId;
  const hasItemFocus = currentItemIndex >= 0;
  const hasSelectedFocus = currentSelectedIndex >= 0;
  const hasMainFocus = visible && (hasSearchFocus || hasItemFocus);
  const hasSelectedSidebarFocus = visible && hasSelectedFocus;

  const moveWithinModalList = useCallback(
    (direction: "up" | "down") => {
      if (hasSelectedFocus) {
        const nextIndex =
          currentSelectedIndex + (direction === "down" ? 1 : -1);
        const nextItem = selectedItems[nextIndex];

        if (nextItem) {
          setFocus(nextItem.focusId);
          return;
        }

        return;
      }

      if (hasSearchFocus) {
        if (direction === "down" && items.length > 0) {
          focusItem(0, "top");
        }

        return;
      }

      if (!hasItemFocus) {
        moveFocus(direction);
        return;
      }

      const nextIndex = currentItemIndex + (direction === "down" ? 1 : -1);

      if (nextIndex < 0) {
        setFocus(searchFocusId);
        return;
      }

      const nextItem = items[nextIndex];

      if (!nextItem) return;

      if (!focusItemCentered(nextIndex)) {
        setFocus(nextItem.focusId);
      }
    },
    [
      currentItemIndex,
      currentSelectedIndex,
      focusItem,
      focusItemCentered,
      hasItemFocus,
      hasSearchFocus,
      hasSelectedFocus,
      items,
      moveFocus,
      searchFocusId,
      selectedItems,
      setFocus,
    ]
  );

  const moveHorizontallyWithinModal = useCallback(
    (direction: "left" | "right") => {
      if (direction === "right" && (hasSearchFocus || hasItemFocus)) {
        focusLastSelectedItem();
        return;
      }

      if (direction === "left" && hasSelectedFocus) {
        focusLastMainItem();
        return;
      }

      if (direction === "right" && hasSelectedFocus) {
        return;
      }

      moveFocus(direction);
    },
    [
      focusLastMainItem,
      focusLastSelectedItem,
      hasItemFocus,
      hasSearchFocus,
      hasSelectedFocus,
      moveFocus,
    ]
  );

  useNavigationScreenActions(
    hasMainFocus
      ? {
          direction: {
            right: () => moveHorizontallyWithinModal("right"),
            up: () => moveWithinModalList("up"),
            down: () => moveWithinModalList("down"),
          },
        }
      : hasSelectedSidebarFocus
        ? {
            direction: {
              left: () => moveHorizontallyWithinModal("left"),
              right: () => moveHorizontallyWithinModal("right"),
              up: () => moveWithinModalList("up"),
              down: () => moveWithinModalList("down"),
            },
          }
        : {}
  );
}
