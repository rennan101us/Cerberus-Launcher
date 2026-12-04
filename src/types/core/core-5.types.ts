import type { Download, Game, CatalogueGameIdentity } from "../level.types";
import type { AchievementSet, GameShop } from "../game.types";
import type { RecompilationSummary } from "../recompilation.types";
import type { ShopAssets } from "./core-1.types";

export type NotificationType =
  | "FRIEND_REQUEST_RECEIVED"
  | "FRIEND_REQUEST_ACCEPTED"
  | "BADGE_RECEIVED"
  | "REVIEW_UPVOTE"
  | "REVIEW_ANSWER"
  | "REVIEW_ANSWER_UPVOTE"
  | "SOUVENIR_LIKE"
  | "RETROACHIEVEMENTS_CREDENTIALS_RESTORED"
  | "RETROACHIEVEMENTS_CREDENTIALS_INVALID"
  | "RETROACHIEVEMENTS_SYNC_FAILED"
  | "CLOUD_GIFT_RECEIVED"
  | "LEADERBOARD_RANK_CHANGED"
  | "LEADERBOARD_MISSING_PHOTO";

export type LocalNotificationType =
  | "EXTRACTION_COMPLETE"
  | "DOWNLOAD_COMPLETE"
  | "UPDATE_AVAILABLE"
  | "ACHIEVEMENT_UNLOCKED"
  | "SCAN_GAMES_COMPLETE";

export interface Notification {
  id: string;
  type: NotificationType;
  variables: Record<string, string>;
  pictureUrl: string | null;
  url: string | null;
  isRead: boolean;
  priority: number;
  createdAt: string;
}

export interface LocalNotification {
  id: string;
  type: LocalNotificationType;
  title: string;
  description: string;
  pictureUrl: string | null;
  url: string | null;
  isRead: boolean;
  createdAt: string;
}

export type CerberusAnnouncement = Pick<
  LocalNotification,
  "id" | "title" | "description" | "url"
>;

export type MergedNotification =
  | (Notification & { source: "api" })
  | (LocalNotification & { source: "local" });

export interface NotificationsResponse {
  notifications: Notification[];
  pagination: {
    total: number;
    take: number;
    skip: number;
    hasMore: boolean;
  };
}

export interface NotificationCountResponse {
  count: number;
}

export interface NotificationsChangedDetail {
  apiUnreadDelta?: number;
  resetApiUnread?: boolean;
}

export interface ComparedAchievements {
  achievementsPointsTotal: number;
  owner: {
    totalAchievementCount: number;
    unlockedAchievementCount: number;
    achievementsPointsEarnedSum?: number;
  };
  target: {
    displayName: string;
    profileImageUrl: string;
    totalAchievementCount: number;
    unlockedAchievementCount: number;
    achievementsPointsEarnedSum: number;
  };
  achievements: {
    hidden: boolean;
    icon: string;
    displayName: string;
    description: string;
    points?: number;
    globalUnlockPercentage?: number | null;
    set?: AchievementSet | null;
    ownerStat?: {
      unlocked: boolean;
      unlockTime: number;
      hardcoreUnlockTime?: number | null;
    };
    targetStat: {
      unlocked: boolean;
      unlockTime: number;
      hardcoreUnlockTime?: number | null;
    };
  }[];
}

export interface CatalogueSearchPayload {
  title: string;
  sortBy:
    | "popularity"
    | "reviewScore"
    | "alphabetical"
    | "hydraScore"
    | "releaseDate";
  sortOrder: "asc" | "desc";
  downloadSourceFingerprints: string[];
  tags: number[];
  publishers: string[];
  genres: string[];
  developers: string[];
  protondbSupportBadges: (
    | "borked"
    | "bronze"
    | "silver"
    | "gold"
    | "platinum"
  )[];
  deckCompatibility: ("verified" | "playable" | "unsupported" | "unknown")[];
  releaseYear?: { gte?: number; lte?: number };
  shops?: string[];
  platforms?: string[];
  recompilation?: "has";
}

export interface ProtonDBData {
  tier: string | null;
  confidence: string | null;
  score: number | null;
  total: number | null;
  trendingTier: string | null;
  resolvedCategory: number | null;
  deckCompatibility: "verified" | "playable" | "unsupported" | "unknown" | null;
}

export type CatalogueSearchResult = {
  id: string;
  objectId: string;
  title: string;
  shop: GameShop;
  genres: string[];
  releaseYear: number | null;
  tier?: string | null;
  bestReportedTier?: string | null;
  protondbSupportBadge?: string | null;
  protondbSupportBadges?: string[];
  deckCompatibility?: string | null;
  deckCompatibilities?: string[];
  platform?: string;
  alternateNames?: string[];
  developers?: string[];
  publishers?: string[];
  skus?: string[];
  recompilations?: RecompilationSummary[];
} & Pick<ShopAssets, "libraryImageUrl" | "downloadSources">;

export type LibraryGame = Game &
  Partial<ShopAssets> & {
    id: string;
    download: Download | null;
    unlockedAchievementCount?: number;
    achievementCount?: number;
  };

export type LibraryGamePresentation = LibraryGame & {
  members: LibraryGame[];
  operationalGame: LibraryGame;
  achievementGame?: LibraryGame;
  downloadGame: LibraryGame;
  catalogueGame: CatalogueGameIdentity;
  availableShops: GameShop[];
};

export type UserGameDetails = ShopAssets & {
  id: string;
  playTimeInSeconds: number;
  unlockedAchievementCount: number;
  achievementsPointsEarnedSum: number;
  lastTimePlayed: Date | null;
  isDeleted: boolean;
  isFavorite: boolean;
  friendsWhoPlayed: {
    id: string;
    displayName: string;
    profileImageUrl: string | null;
    lastTimePlayed: Date | null;
    playTimeInSeconds: number;
  }[];
};

export type ExtractionFailure =
  | { reason: "unsupported-format"; format: string }
  | { reason: "file-not-found" }
  | { reason: "pkg-keys-unavailable" };
