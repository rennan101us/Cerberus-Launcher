import type { LibraryGame } from "@types";
import { type LibraryViewMode, LIBRARY_SECONDARY_FILTER_STORAGE_KEY, LIBRARY_SORT_BY_STORAGE_KEY, LIBRARY_TAB_STORAGE_KEY, LIBRARY_VIEW_MODE_STORAGE_KEY, type LibrarySecondaryFilter, isLibraryViewMode, type LibraryFilterTab, type LibrarySortOption, isLibrarySecondaryFilter, isLibrarySortOption } from "../../../components";

export interface GameContextMenuState {
  game: LibraryGame | null;
  visible: boolean;
  position: { x: number; y: number };
  restoreFocusId: string | null;
}

export const DEFAULT_MENU_POSITION = { x: 0, y: 0 };

export const LIBRARY_TAB_PREFERENCES_STORAGE_KEY = "bp_library_tab_preferences_v1";

export interface LibraryTabPreferences {
  viewMode: LibraryViewMode;
  sortBy: LibrarySortOption;
  filterBy: LibrarySecondaryFilter;
}

export type LibraryTabPreferencesMap = Record<string, Partial<LibraryTabPreferences>>;

export function getInitialLibraryViewMode(): LibraryViewMode {
  return getInitialLibraryStoredValue(
    LIBRARY_VIEW_MODE_STORAGE_KEY,
    isLibraryViewMode,
    "shelves"
  );
}

export function getInitialLibrarySortOption(): LibrarySortOption {
  return getInitialLibraryStoredValue(
    LIBRARY_SORT_BY_STORAGE_KEY,
    isLibrarySortOption,
    "last_played"
  );
}

export function getInitialLibrarySecondaryFilter(): LibrarySecondaryFilter {
  return getInitialLibraryStoredValue(
    LIBRARY_SECONDARY_FILTER_STORAGE_KEY,
    isLibrarySecondaryFilter,
    "all_games"
  );
}

export function getInitialLibraryTabPreferences(): LibraryTabPreferencesMap {
  if (globalThis.window === undefined) {
    return {};
  }

  try {
    const raw = globalThis.window.localStorage.getItem(
      LIBRARY_TAB_PREFERENCES_STORAGE_KEY
    );
    if (!raw) return {};

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};

    const sanitized: LibraryTabPreferencesMap = {};
    for (const [tabId, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== "object") continue;
      const record = entry as Record<string, unknown>;
      const tabPref: Partial<LibraryTabPreferences> = {};

      if (
        typeof record.viewMode === "string" &&
        isLibraryViewMode(record.viewMode)
      ) {
        tabPref.viewMode = record.viewMode;
      }
      if (
        typeof record.sortBy === "string" &&
        isLibrarySortOption(record.sortBy)
      ) {
        tabPref.sortBy = record.sortBy;
      }
      if (
        typeof record.filterBy === "string" &&
        isLibrarySecondaryFilter(record.filterBy)
      ) {
        tabPref.filterBy = record.filterBy;
      }

      if (Object.keys(tabPref).length > 0) {
        sanitized[tabId] = tabPref;
      }
    }

    return sanitized;
  } catch {
    return {};
  }
}

export function getInitialLibraryFilterTab(): LibraryFilterTab {
  return getInitialLibraryStoredValue(
    LIBRARY_TAB_STORAGE_KEY,
    (value): value is LibraryFilterTab => Boolean(value),
    "all"
  );
}

export function getInitialLibraryStoredValue<TValue extends string>(
  storageKey: string,
  validator: (value: string | null | undefined) => value is TValue,
  fallbackValue: TValue
) {
  if (globalThis.window === undefined) {
    return fallbackValue;
  }

  try {
    const storedValue = globalThis.window.localStorage.getItem(storageKey);

    return validator(storedValue) ? storedValue : fallbackValue;
  } catch {
    return fallbackValue;
  }
}
