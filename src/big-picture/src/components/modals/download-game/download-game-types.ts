import type useEmblaCarousel from "embla-carousel-react";
import type { DownloadSource, Game, GameRepack } from "@types";
import type { DownloadOptionsEmptyStateReason } from "../../../hooks";
import type { DownloadOptionsSortBy } from "../../../helpers";

export interface DownloadGameModalProps {
  visible: boolean;
  onClose: () => void;
  game: {
    objectId: string;
    shop: Game["shop"];
    title: string;
    libraryHeroImageUrl: string | null;
    iconUrl?: string | null;
    libraryImageUrl?: string | null;
    coverImageUrl?: string | null;
    downloadSources?: string[];
  };
}

export interface SteamDownloadOptionData {
  title: string;
  onSelect: () => void;
}

export interface DownloadGameSourceListProps {
  onClose: () => void;
  steamOption: SteamDownloadOptionData | null;
  epicOption: SteamDownloadOptionData | null;
  gogOption: SteamDownloadOptionData | null;
  onSelectOption: (option: GameRepack) => void;
  downloadOptions: GameRepack[];
  localDownloadSources: DownloadSource[];
  isCheckingSources: boolean;
  isLoading: boolean;
  emptyStateReason: DownloadOptionsEmptyStateReason | null;
  searchTerm: string;
  onSearchTermChange: (value: string) => void;
  selectedSources: string[];
  onToggleSource: (sourceId: string) => void;
  selectedSortOption: DownloadOptionsSortBy;
  onSelectedSortOptionChange: (value: DownloadOptionsSortBy) => void;
}

export interface DownloadDirectorySuggestion {
  title: string;
  path: string;
  freeBytes: number | null;
  totalBytes: number | null;
}

export interface DownloadGameOptionsProps {
  game: DownloadGameModalProps["game"];
  option: GameRepack;
  visible: boolean;
  onClose: () => void;
  downloadDirectorySuggestions: DownloadDirectorySuggestion[];
  selectedDownloadPath: string;
  automaticExtractionEnabled: boolean;
  deleteArchiveFilesAfterExtraction: boolean;
  onSelectDownloadPath: (path: string) => void;
  onAutomaticExtractionChange: (checked: boolean) => void;
  onDeleteArchiveFilesAfterExtractionChange: (checked: boolean) => void;
}

export const DOWNLOAD_SORT_OPTIONS: Array<{
  value: DownloadOptionsSortBy;
  label: string;
}> = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "largest", label: "Largest" },
  { value: "smallest", label: "Smallest" },
];

export enum DownloadGameStep {
  SourceList,
  Options,
}

export type StepTransitionPhase = "idle" | "exiting" | "entering";

export type SourceCarouselEmblaApi = ReturnType<typeof useEmblaCarousel>[1];
export type ResolvedSourceCarouselEmblaApi = NonNullable<SourceCarouselEmblaApi>;

export const PARTIAL_VISIBLE_SOURCE_RATIO = 0.5;
export const SLIDE_MEASUREMENT_EPSILON_PX = 1;
export const DOWNLOAD_GAME_STEP_FADE_DURATION_SECONDS = 0.1;
export const DOWNLOAD_GAME_STEP_HEIGHT_DURATION_SECONDS = 0.15;
export const DOWNLOAD_GAME_SOURCE_CAROUSEL_REGION_ID =
  "download-game-modal-source-carousel";
export const DOWNLOAD_GAME_AUTOMATIC_EXTRACT_CHECKBOX_ID =
  "download-game-modal-automatic-extract";
export const DOWNLOAD_GAME_DELETE_ARCHIVE_CHECKBOX_ID =
  "download-game-modal-delete-archive";
export const DOWNLOAD_GAME_EMPTY_STATE_SETTINGS_BUTTON_ID =
  "download-game-modal-empty-state-settings";

export function getSourceFocusId(
  sourceId: string,
  sourceName: string,
  index: number
) {
  const normalizedSource = sourceName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `download-game-source-${sourceId}-${normalizedSource || "source"}-${index}`;
}

export function getSearchQueryPreview(query: string, maxCharacters = 16) {
  if (query.length <= maxCharacters) return query;

  return `${query.slice(0, maxCharacters).trimEnd()}...`;
}
