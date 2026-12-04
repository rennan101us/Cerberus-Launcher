import type { Downloader } from "@shared";
import type { GameShop } from "../game.types";
import type { DownloadStatus } from "../download.types";
import type { ClassicsDisc } from "../emulator.types";
import type { EpicDownloadMetadata, EpicInstallation } from "../epic-managed.types";
import type { MacOSCompatibilityOptions } from "../crossover.types";
import type { NxGameRuntimeConfig, SwitchGeneration } from "../nxnative.types";

export type SubscriptionStatus = "active" | "pending" | "cancelled";

export interface Subscription {
  id: string;
  status: SubscriptionStatus;
  plan: { id: string; name: string };
  expiresAt: string | null;
  paymentMethod: "pix" | "paypal";
}

export interface Auth {
  accessToken: string;
  refreshToken: string;
  tokenExpirationTimestamp: number;
  workwondersJwt: string;
}

export interface User {
  id: string;
  displayName: string;
  profileImageUrl: string | null;
  backgroundImageUrl: string | null;
  subscription: Subscription | null;
}

export interface CatalogueGameIdentity {
  shop: GameShop;
  objectId: string;
}

export interface LibraryCatalogueMetadata {
  canonicalId?: string;
  catalogueGame?: CatalogueGameIdentity;
  availableShops?: GameShop[];
}

export interface Game extends LibraryCatalogueMetadata {
  title: string;
  iconUrl: string | null;
  coverImageUrl?: string | null;
  libraryImageUrl?: string | null;
  libraryHeroImageUrl: string | null;
  logoImageUrl: string | null;
  customIconUrl?: string | null;
  customLogoImageUrl?: string | null;
  customHeroImageUrl?: string | null;
  customCoverImageUrl?: string | null;
  originalIconPath?: string | null;
  originalLogoPath?: string | null;
  originalHeroPath?: string | null;
  customOriginalIconPath?: string | null;
  customOriginalLogoPath?: string | null;
  customOriginalHeroPath?: string | null;
  customOriginalCoverPath?: string | null;
  playTimeInMilliseconds: number;
  steamPlayTimeInMilliseconds?: number;
  epicPlayTimeInMilliseconds?: number;
  epicInstallation?: EpicInstallation;
  hasActiveEpicImport?: boolean;
  epicImportScope?: {
    environment: string;
    userId: string;
    connectionId: string;
  };
  hasActiveSteamImport?: boolean;
  enableHydraPlaytimeTracking?: boolean;
  unsyncedDeltaPlayTimeInMilliseconds?: number;
  lastTimePlayed: Date | null;
  addedToLibraryAt?: Date | null;
  objectId: string;
  shop: GameShop;
  remoteId: string | null;
  source?: "hydra" | "steam" | "epic" | "gog" | "xbox" | "luna" | "geforce_now";
  collectionIds?: string[];
  collectionPositions?: Record<string, number>;
  isDeleted: boolean;
  winePrefixPath?: string | null;
  hasOnlineFix?: boolean;
  onlineFixDonorAppId?: number;
  onlineFixAppliedAt?: string;
  onlineFixSource?: "curated" | "custom_zip";
  macOSCompatibility?: MacOSCompatibilityOptions;
  protonPath?: string | null;
  executablePath?: string | null;
  executablePathUpdatedAt?: Date | null;
  trackingExecutablePaths?: string[] | null;
  trackingExecutablePathsUpdatedAt?: Date | null;
  launchOptions?: string | null;
  autoRunMangohud?: boolean | null;
  autoRunGamemode?: boolean | null;
  favorite?: boolean;
  backlog?: boolean;
  isHiddenFromOthers?: boolean;
  isConcealed?: boolean;
  isPinned?: boolean;
  achievementCount?: number;
  unlockedAchievementCount?: number;
  reportedUnlockedAchievementCount?: number;
  pinnedDate?: Date | null;
  automaticCloudSync?: boolean;
  hasManuallyUpdatedPlaytime?: boolean;
  newDownloadOptionsCount?: number;
  installedSizeInBytes?: number | null;
  installerSizeInBytes?: number | null;
  steamShortcutAppId?: number;
  platform?: string | null;
  discs?: ClassicsDisc[];
  selectedDiscPath?: string | null;
  dontAskDiscSelection?: boolean;
  romSizeBytes?: number | null;
  switchTitleId?: string | null;
  switchGeneration?: SwitchGeneration | null;
  switchRomPath?: string | null;
  switchPortedAppPath?: string | null;
  switchPortedIpaPath?: string | null;
  switchPortedApkPath?: string | null;
  switchRuntimeConfig?: NxGameRuntimeConfig | null;
  controllerProfileId?: string | null;
  playerProfileIds?: Record<string, string> | null;
  installedVersion?: string | null;
  latestAvailableVersion?: string | null;
  updateSourceUrl?: string | null;
  updateAvailable?: boolean;
  lastUpdateCheckAt?: string | null;
  updateRollbackPath?: string | null;
  updateBackupSavePath?: string | null;
}

export interface DownloadFile {
  index: number;
  path: string;
  size: number;
  bytesDownloaded: number;
  completed: boolean;
}

export interface Download {
  agentPreparationId?: string;
  epic?: EpicDownloadMetadata;
  gog?: {
    installerId: string;
    platform: "mac" | "windows";
    version?: string;
    installerFile?: string;
  };
  shop: GameShop;
  objectId: string;
  uri: string;
  /** Ordered part URIs of a multi-part hoster download. `uri` is the first part. */
  parts?: string[];
  folderName: string | null;
  downloadPath: string;
  progress: number;
  downloader: Downloader;
  bytesDownloaded: number;
  fileSize: number | null;
  shouldSeed: boolean;
  status: DownloadStatus | null;
  queued: boolean;
  pinnedToHero?: boolean;
  timestamp: number;
  extracting: boolean;
  extractionProgress?: number;
  installerLaunched?: boolean;
  installerRunning?: boolean;
  installerStartedAt?: number;
  installerPath?: string;
  hasInstaller?: boolean;
  sourceArchiveName?: string;
  // Archives Hydra started extracting in place, kept until the whole download
  // is extracted. Only these are resumed, since a progress file next to an
  // archive may have come with the download.
  inPlaceArchives?: string[];
  automaticallyExtract: boolean;
  automaticallyDeleteArchiveFiles: boolean;
  fileIndices?: number[];
  files?: DownloadFile[];
  selectedFilesSize?: number | null;
  realDebridTorrentId?: string;
  awaitingDebrid?: boolean;
  debridAutoResume?: boolean;
  debridQueueOnly?: boolean;
  debridQueuePosition?: number;
  debridPreparationDeadline?: number;
  customTrackers?: string[];
}

export interface DownloadLayoutState {
  version: 1;
  queueOrder: string[];
  pausedOrder: string[];
}

export type AchievementCustomNotificationPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export interface DownloadDirectoryPreference {
  path: string;
  createdAt: string;
  source: "manual" | "auto";
}

export type CerberusGamingPlatform =
  | "windows"
  | "macos"
  | "switch_mac"
  | "switch_ios"
  | "switch_android";
