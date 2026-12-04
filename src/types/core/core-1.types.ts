import type { DownloadSourceStatus } from "@shared";
import type { SteamAppDetails } from "../steam.types";
import type { LibraryCatalogueMetadata } from "../level.types";
import type { GameShop } from "../game.types";
import type { ArtworkAssetType } from "../artwork.types";

export type FriendRequestAction = "ACCEPTED" | "REFUSED" | "CANCEL";

export type HydraCloudFeature =
  | "achievements"
  | "backup"
  | "achievements-points"
  | "customization"
  | "vikingfile";

export interface DiskUsage {
  free: number;
  total: number;
}

export interface GameRepack {
  id: string;
  title: string;
  fileSize: string | null;
  uris: string[];
  /** Mirrors split into parts. Each group lists one hoster's parts in order. */
  uriGroups?: string[][];
  unavailableUris: string[];
  uploadDate: string | null;
  downloadSourceId: string;
  downloadSourceName: string;
  createdAt: string;
  version?: string | null;
  sourcePageUrl?: string | null;
}

export interface MasterSourceManifestEntry {
  name: string;
  url: string;
  kind?: "hydra" | "pc-port" | "switch";
  adapter?: "exclusive-repacks";
  sourceUrl?: string;
}

export interface MasterManifestChildStatus {
  name: string;
  url: string;
  canonicalUrl: string;
  kind: "hydra" | "pc-port" | "switch";
  adapter?: "exclusive-repacks";
  sourceUrl?: string;
  status: "matched" | "failed" | "needs_verification";
  downloadCount: number;
  lastError?: string | null;
  dedupedWithIndividual?: boolean;
}

export interface PcPortCatalogueItem {
  id: string;
  postUrl: string;
  title: string;
  rawTitle: string;
  normalizedTitle: string;
  version: string | null;
  fileSize: string | null;
  coverUrl: string | null;
  compatibleUris: string[];
  externalUris: string[];
  portSignals: string[];
  sourceId: string;
  sourceName: string;
  updatedAt: string;
}

export interface DownloadSource {
  id: string;
  name: string;
  url: string;
  status: DownloadSourceStatus;
  downloadCount: number;
  fingerprint?: string;
  isRemote?: true;
  createdAt: string;
  sourceKind?: "hydra" | "switch" | "pc-port" | "master";
  adapter?: "exclusive-repacks";
  sourceUrl?: string;
  needsVerification?: boolean;
  childSources?: MasterManifestChildStatus[];
  isEnabled?: boolean;
  lastSyncAt?: string;
  lastError?: string | null;
  matchedTitleIds?: string[];
}

export interface ProtonVersion {
  name: string;
  path: string;
  source?: "steam" | "compatibility_tools" | "unknown";
}

export interface CatalogueImageVariants {
  base: string;
  widths: number[];
  thumbHash: string | null;
}

export type CatalogueImages = Record<string, CatalogueImageVariants>;

export interface ShopAssets {
  objectId: string;
  shop: GameShop;
  title: string;
  iconUrl: string | null;
  libraryHeroImageUrl: string | null;
  libraryImageUrl: string | null;
  logoImageUrl: string | null;
  logoPosition: string | null;
  coverImageUrl: string | null;
  downloadSources: string[];
  selectedArtworkTypes?: ArtworkAssetType[];
  epicArtworkUpdatedAtByType?: Partial<
    Record<"icon" | "portrait" | "landscape", number>
  >;
  images?: CatalogueImages;
}

export type SteamHeroFeedCategory = "most_played" | "trending";

export type HeroGame = Pick<
  ShopAssets,
  "shop" | "objectId" | "title" | "libraryHeroImageUrl" | "libraryImageUrl" | "coverImageUrl"
>;

export interface EpicFreeGame extends ShopAssets {
  description: string;
  pageSlug: string;
  storeUrl: string;
  isFreeNow: boolean;
  isUpcoming: boolean;
  startDate?: string;
  endDate?: string;
  originalPriceFormatted?: string;
}

export interface IgdbSimilarGameSummary {
  id: number;
  name: string;
  coverUrl: string | null;
}

export type ShopDetails = SteamAppDetails & {
  objectId: string;
  platform?: string;
  skus?: string[];
  retroAchievementsGameId?: number | null;
  descriptionLanguage?: string;
  igdbId?: number | null;
  igdbRating?: number | null;
  igdbSimilarGames?: IgdbSimilarGameSummary[];
};

export interface ICloudSaveStatus {
  available: boolean;
  rootPath: string;
  writable: boolean;
  error?: string;
}

export interface ICloudGameSaveInfo {
  available: boolean;
  writable: boolean;
  icloudBackupExists: boolean;
  icloudFolderPath: string;
  lastSyncedAt: string | null;
  backupFileCount: number;
  backupTotalBytes: number;
  localFileCount: number;
  localTotalBytes: number;
  localSavePaths: string[];
  customSavePath: string | null;
  autoSyncEnabled: boolean;
  winePrefixUsed: string | null;
}

export interface MacNativeDownloadOption {
  id: string;
  title: string;
  source: "appstorrent" | "torrentmac";
  sourceLabel: string;
  url: string;
  hoster: string;
  fileSize: string | null;
  isTorrent: boolean;
  detailUrl: string;
}

export interface MacNativeCatalogueItem {
  id: string;
  objectId: string;
  title: string;
  normalizedTitle: string;
  version: string | null;
  coverUrl: string | null;
  iconUrl: string | null;
  summary: string | null;
  fileSize: string | null;
  publishedAt: string | null;
  sources: Array<{
    source: "appstorrent" | "torrentmac";
    sourceLabel: string;
    detailUrl: string;
    fileSize: string | null;
    version: string | null;
  }>;
}

export type ShopDetailsWithAssets = ShopDetails & {
  assets: ShopAssets | null;
};

export interface TorrentFile {
  index: number;
  path: string;
  length: number;
}

export interface TorrentFilesResponse {
  infoHash: string;
  name: string;
  totalSize: number;
  files: TorrentFile[];
  archiveOnly?: boolean;
}

export type UserGame = LibraryCatalogueMetadata & {
  objectId: string;
  shop: GameShop;
  title: string;
  playTimeInSeconds: number;
  lastTimePlayed: Date | null;
  unlockedAchievementCount: number;
  achievementCount: number;
  achievementsPointsEarnedSum: number;
  hasManuallyUpdatedPlaytime: boolean;
  hasActiveSteamImport?: boolean;
  hasActiveEpicImport?: boolean;
  runtimeByPlatform?: { hydra?: number; steam?: number; epic?: number };
  isFavorite: boolean;
  isHiddenFromOthers?: boolean;
  isConcealed?: boolean;
  isPinned: boolean;
  pinnedDate?: Date | null;
  customLibraryImageUrl?: string | null;
  customLibraryHeroImageUrl?: string | null;
  customLogoImageUrl?: string | null;
  customIconUrl?: string | null;
} & ShopAssets;

export interface UserLibraryResponse {
  totalCount: number;
  library: UserGame[];
  pinnedGames: UserGame[];
}

export interface GameCollection {
  id: string;
  name: string;
  gamesCount: number;
}
