import { BookOpenIcon, ClockCountdownIcon, PlayIcon, StarIcon } from "@phosphor-icons/react";
import { getDisplayedPlayTimeInMilliseconds } from "@shared";
import type { DownloadProgress, LibraryGame } from "@types";
import type { FocusNode, FocusRegion } from "../../../services";
import { BIG_PICTURE_SIDEBAR_LIBRARY_FILTER_ALL_ID, BIG_PICTURE_SIDEBAR_LIBRARY_FILTER_FAVORITES_ID, BIG_PICTURE_SIDEBAR_LIBRARY_FILTER_READY_TO_PLAY_ID, BIG_PICTURE_SIDEBAR_LIBRARY_FILTER_RECENTLY_PLAYED_ID } from "../../navigation";
import { isLibraryGamePlayable } from "../../../components/pages/library/library-data";

export type SidebarLibraryFilter =
  | "all"
  | "ready_to_play"
  | "recently_played"
  | "favorites";

export const SIDEBAR_LIBRARY_FILTERS = [
  {
    value: "all",
    label: "Library",
    focusId: BIG_PICTURE_SIDEBAR_LIBRARY_FILTER_ALL_ID,
  },
  {
    value: "ready_to_play",
    label: "Ready to Play",
    focusId: BIG_PICTURE_SIDEBAR_LIBRARY_FILTER_READY_TO_PLAY_ID,
  },
  {
    value: "recently_played",
    label: "Recent",
    focusId: BIG_PICTURE_SIDEBAR_LIBRARY_FILTER_RECENTLY_PLAYED_ID,
  },
  {
    value: "favorites",
    label: "Favorites",
    focusId: BIG_PICTURE_SIDEBAR_LIBRARY_FILTER_FAVORITES_ID,
  },
] satisfies Array<{
  value: SidebarLibraryFilter;
  label: string;
  focusId: string;
}>;

export const SIDEBAR_LIBRARY_FILTER_FOCUS_IDS: Record<SidebarLibraryFilter, string> = {
  all: BIG_PICTURE_SIDEBAR_LIBRARY_FILTER_ALL_ID,
  ready_to_play: BIG_PICTURE_SIDEBAR_LIBRARY_FILTER_READY_TO_PLAY_ID,
  recently_played: BIG_PICTURE_SIDEBAR_LIBRARY_FILTER_RECENTLY_PLAYED_ID,
  favorites: BIG_PICTURE_SIDEBAR_LIBRARY_FILTER_FAVORITES_ID,
};

export const SIDEBAR_LIBRARY_FILTER_STORAGE_KEY =
  "hydra:big-picture:sidebar-library-filter";

export function getInitialSidebarLibraryFilter(): SidebarLibraryFilter {
  try {
    const storedValue = globalThis.window.localStorage.getItem(
      SIDEBAR_LIBRARY_FILTER_STORAGE_KEY
    );

    return (
      SIDEBAR_LIBRARY_FILTERS.find((filter) => filter.value === storedValue)
        ?.value ?? "all"
    );
  } catch {
    return "all";
  }
}

export function isFocusedNodeWithinRegion(
  currentFocusId: string | null,
  nodes: FocusNode[],
  regions: FocusRegion[],
  regionId: string
) {
  const focusedNode = currentFocusId
    ? nodes.find((node) => node.id === currentFocusId)
    : null;

  if (!focusedNode) return false;

  let currentRegionId: string | null = focusedNode.regionId;

  while (currentRegionId) {
    if (currentRegionId === regionId) {
      return true;
    }

    currentRegionId =
      regions.find((region) => region.id === currentRegionId)?.parentRegionId ??
      null;
  }

  return false;
}

export function compareGamesByTitle(a: LibraryGame, b: LibraryGame) {
  return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
}

export function getDateTimestamp(date: Date | string | null | undefined) {
  if (!date) return null;

  const timestamp = new Date(date).getTime();

  return Number.isNaN(timestamp) ? null : timestamp;
}

export function getLastPlayedTimestamp(game: LibraryGame) {
  return getDateTimestamp(game.lastTimePlayed);
}

export function getExecutablePathUpdatedTimestamp(game: LibraryGame) {
  return getDateTimestamp(game.executablePathUpdatedAt);
}

export function compareGamesByLastPlayed(a: LibraryGame, b: LibraryGame) {
  const aLastPlayed = getLastPlayedTimestamp(a);
  const bLastPlayed = getLastPlayedTimestamp(b);

  if (aLastPlayed !== null && bLastPlayed !== null) {
    const lastPlayedDifference = bLastPlayed - aLastPlayed;
    if (lastPlayedDifference !== 0) return lastPlayedDifference;
  }

  if (aLastPlayed !== null) return -1;
  if (bLastPlayed !== null) return 1;

  return compareGamesByTitle(a, b);
}

export function compareGamesByExecutablePathUpdatedAt(a: LibraryGame, b: LibraryGame) {
  const aUpdatedAt = getExecutablePathUpdatedTimestamp(a);
  const bUpdatedAt = getExecutablePathUpdatedTimestamp(b);

  if (aUpdatedAt !== null && bUpdatedAt !== null) {
    const updatedAtDifference = bUpdatedAt - aUpdatedAt;
    if (updatedAtDifference !== 0) return updatedAtDifference;
  }

  if (aUpdatedAt !== null) return -1;
  if (bUpdatedAt !== null) return 1;

  return compareGamesByTitle(a, b);
}

export function compareGamesByPlaytime(a: LibraryGame, b: LibraryGame) {
  const playtimeDifference =
    getDisplayedPlayTimeInMilliseconds(b) -
    getDisplayedPlayTimeInMilliseconds(a);

  if (playtimeDifference !== 0) return playtimeDifference;

  return compareGamesByTitle(a, b);
}

export function formatSidebarProgress(progress?: number | null) {
  if (!progress || !Number.isFinite(progress)) return "0%";

  const percentage = Math.round(Math.min(Math.max(progress, 0), 1) * 100);

  return `${percentage}%`;
}

export function getSidebarGameStatus(
  game: LibraryGame,
  runningGameIds: Set<string>,
  lastDownloadPacket: DownloadProgress | null,
  extractionProgressByGameId: Record<string, number>
) {
  if (runningGameIds.has(game.id)) {
    return "Playing now";
  }

  const download = game.download;
  if (!download) return null;

  if (download.extracting || download.status === "extracting") {
    const progress =
      extractionProgressByGameId[game.id] ?? download.extractionProgress;

    return `Extracting - ${formatSidebarProgress(progress)}`;
  }

  if (download.status === "active") {
    const progress =
      lastDownloadPacket?.gameId === game.id
        ? lastDownloadPacket.progress
        : download.progress;

    return `Downloading - ${formatSidebarProgress(progress)}`;
  }

  if (download.status === "seeding") {
    return "Seeding";
  }

  if (download.queued) {
    return "Download Queued";
  }

  if (download.status === "paused") {
    return "Download Paused";
  }

  return null;
}

export function getSidebarLibraryFilterIcon(filter: SidebarLibraryFilter) {
  if (filter === "all") {
    return <BookOpenIcon size={24} />;
  }

  if (filter === "ready_to_play") {
    return <PlayIcon size={24} />;
  }

  if (filter === "favorites") {
    return <StarIcon size={24} />;
  }

  return <ClockCountdownIcon size={24} />;
}

export function filterSidebarLibraryGames(
  library: LibraryGame[],
  selectedFilter: SidebarLibraryFilter
) {
  if (selectedFilter === "all") {
    return [...library].sort(compareGamesByTitle);
  }

  if (selectedFilter === "ready_to_play") {
    return library
      .filter(isLibraryGamePlayable)
      .sort(compareGamesByExecutablePathUpdatedAt);
  }

  if (selectedFilter === "favorites") {
    return library.filter((game) => game.favorite).sort(compareGamesByPlaytime);
  }

  return library
    .filter((game) => getLastPlayedTimestamp(game) !== null)
    .sort(compareGamesByLastPlayed);
}
