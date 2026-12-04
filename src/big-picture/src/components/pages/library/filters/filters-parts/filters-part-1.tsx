import type { GameCollection, LibraryGame } from "@types";
import { type DropdownSelectOption } from "../../../../common";
import { type LibraryFilterCounts, type LibraryFilterTab, type LibrarySecondaryFilter, type LibrarySortOption, type LibraryViewMode } from "../../library-data";

export const SORT_OPTIONS = [
  { value: "last_played", label: "Last Played" },
  { value: "playtime", label: "Most Played" },
  { value: "title_asc", label: "Alphabetical (A-Z)" },
  { value: "title_desc", label: "Alphabetical (Z-A)" },
  { value: "added_desc", label: "Newest Added" },
  { value: "added_asc", label: "Oldest Added" },
] satisfies Array<DropdownSelectOption<LibrarySortOption>>;

export const FILTER_OPTIONS = [
  { value: "all_games", label: "All Games" },
  { value: "installed", label: "Installed" },
  { value: "not_installed", label: "Not Installed" },
  { value: "never_played", label: "Never Played" },
  { value: "shop_steam", label: "Steam" },
  { value: "shop_epic", label: "Epic Games" },
  { value: "shop_gog", label: "GOG" },
  { value: "shop_launchbox", label: "Classics / Emulação" },
  { value: "shop_switch1", label: "Nintendo Switch 1" },
  { value: "shop_switch2", label: "Nintendo Switch 2" },
  { value: "shop_mac_native", label: "macOS Nativos" },
  { value: "shop_luna", label: "Amazon Luna" },
  { value: "shop_geforce_now", label: "NVIDIA GeForce NOW" },
  { value: "shop_custom", label: "Custom / Local" },
] satisfies Array<DropdownSelectOption<LibrarySecondaryFilter>>;

export const TITLE_COMPARE_COLLECTIONS = { sensitivity: "base" } as const;

export interface LibraryFiltersProps {
  selectedTab: LibraryFilterTab;
  onSelectedTabChange: (tab: LibraryFilterTab) => void;
  viewMode: LibraryViewMode;
  onViewModeChange: (viewMode: LibraryViewMode) => void;
  sortBy: LibrarySortOption;
  onSortByChange: (sortBy: LibrarySortOption) => void;
  filterBy: LibrarySecondaryFilter;
  onFilterByChange: (filterBy: LibrarySecondaryFilter) => void;
  search: string;
  onSearchChange: (search: string) => void;
  counts: LibraryFilterCounts;
  library: LibraryGame[];
  collections: GameCollection[];
  firstContentItemId?: string | null;
  onAddGame?: () => void;
}
