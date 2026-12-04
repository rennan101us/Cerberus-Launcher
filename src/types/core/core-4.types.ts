import type { Cracker } from "@shared";
import type { AchievementCustomNotificationPosition } from "../level.types";
import type { GameShop, UnlockedAchievement } from "../game.types";
import type { MissionKind, MissionGroup, MissionUnit, RewardProgress, ProfileVisibility } from "./core-3.types";
import type { ShopAssets } from "./core-1.types";

export interface Mission {
  kind: MissionKind;
  slot: number;
  key: string;
  group: MissionGroup;
  category: string;
  unit: MissionUnit;
  target: number;
  current: number;
  isComplete: boolean;
  isClaimed: boolean;
  pending: number;
  xp: number;
  coins: number;
}

export interface MissionPeriod {
  period: string;
  resetsAt: string;
  missions: Mission[];
}

export interface MissionsResponse {
  cloudBoostPercent: number | null;
  daily: MissionPeriod;
  weekly: MissionPeriod;
  refresh: { isFreeAvailable: boolean; price: number };
}

export type TrailKey =
  | "playtime"
  | "achievements"
  | "souvenirs"
  | "friends"
  | "reviews"
  | "likesReceived";

export interface TrailLevel {
  level: number;
  threshold: number;
  xp: number;
  coins: number;
  isReached: boolean;
  isClaimed: boolean;
}

export interface Trail {
  key: TrailKey;
  group: "solo" | "social";
  current: number;
  isComplete: boolean;
  pending: number;
  levels: TrailLevel[];
}

export interface RewardClaimResponse {
  wasClaimed: boolean;
  xp: number;
  coins: number;
  progress: RewardProgress;
}

export interface MissionRefreshResponse {
  wasFree: boolean;
  mission: Mission;
  progress: RewardProgress;
}

export interface UpdateProfileRequest {
  displayName?: string;
  profileVisibility?: ProfileVisibility;
  souvenirsVisibility?: ProfileVisibility;
  profileImageUrl?: string | null;
  backgroundImageUrl?: string | null;
  bio?: string;
  language?: string;
  allowCloudGifts?: boolean;
  allowLeaderboardNotifications?: boolean;
}

export interface OpenCheckoutOptions {
  path?: "/" | "/gift" | `/gifts/${string}`;
  recipientId?: string;
}

export interface DownloadSourceDownload {
  title: string;
  uris: string[];
  uriGroups?: string[][];
  uploadDate: string;
  fileSize: string;
}

export interface GameStats {
  downloadCount: number;
  playerCount: number;
  averageScore: number | null;
  reviewCount: number;
}

export interface GameReviewAnswer {
  id: string;
  answerHtml: string;
  createdAt: string;
  updatedAt: string;
  upvotes: number;
  downvotes: number;
  isBlocked: boolean;
  hasUpvoted: boolean;
  hasDownvoted: boolean;
  user: {
    id: string;
    displayName: string;
    profileImageUrl: string | null;
    backgroundImageUrl?: string | null;
  };
  translations: {
    [key: string]: string;
  };
  detectedLanguage: string | null;
}

export interface GameReview {
  id: string;
  reviewHtml: string;
  score: number;
  createdAt: string;
  updatedAt: string;
  upvotes: number;
  downvotes: number;
  answerCount: number;
  answers: GameReviewAnswer[];
  isBlocked: boolean;
  hasUpvoted: boolean;
  hasDownvoted: boolean;
  playTimeInSeconds?: number;
  user: {
    id: string;
    displayName: string;
    profileImageUrl: string | null;
    backgroundImageUrl?: string | null;
  };
  translations: {
    [key: string]: string;
  };
  detectedLanguage: string | null;
  recompilation?: {
    slug: string;
    name: string;
    iconUrl: string | null;
  } | null;
}

export interface TrendingGame extends ShopAssets {
  description: string | null;
  uri: string;
}

export interface UserStatsPercentile {
  value: number;
  topPercentile: number;
}

export interface UserStats {
  libraryCount: number;
  friendsCount: number;
  totalPlayTimeInSeconds: UserStatsPercentile;
  achievementsPointsEarnedSum?: UserStatsPercentile;
  unlockedAchievementSum?: number;
}

export interface UpdatedUnlockedAchievements {
  objectId: string;
  shop: GameShop;
  achievements: UnlockedAchievement[];
  souvenirs?: Array<{
    clientId: string;
    id: string;
  }>;
}

export interface AchievementFile {
  type: Cracker;
  filePath: string;
}

export type GameAchievementFiles = {
  [id: string]: AchievementFile[];
};

export interface AchievementMetadataEntry {
  description: string;
  displayName: string;
  hidden: 0 | 1;
  icon: string;
  icongray: string;
  name: string;
}

export type GameLauncherStatus =
  | "generating_achievements"
  | "downloading_achievement_icons"
  | "preparing_compatibility_layer"
  | "compatibility_layer_ready"
  | "compatibility_layer_failed"
  | "game_started"
  | "complete";

export interface GameLauncherStatusPayload {
  gameKey: string;
  status: GameLauncherStatus;
  detail: string | null;
}

export interface AchievementNotificationInfo {
  title: string;
  description?: string;
  iconUrl: string;
  isHidden: boolean;
  isRare: boolean;
  isPlatinum: boolean;
  points?: number;
}

export type AchievementNotificationRequest = {
  id: string;
  batchId: string;
  position: AchievementCustomNotificationPosition;
} & (
  | {
      type: "achievement";
      achievement: AchievementNotificationInfo;
    }
  | {
      type: "combined";
      gameCount: number;
      achievementCount: number;
    }
);

export interface GameArtifact {
  id: string;
  artifactLengthInBytes: number;
  downloadOptionTitle: string | null;
  createdAt: string;
  updatedAt: string;
  hostname: string;
  downloadCount: number;
  label?: string;
  isFrozen: boolean;
}

export type LegacySaveExportResult =
  | { status: "saved"; filePath: string }
  | { status: "cancelled" }
  | { status: "busy" };

export interface LegacySaveExportProgress {
  downloadedBytes: number;
  totalBytes: number | null;
  percentage: number | null;
}

export interface LegacySaveExportIpcProgress extends LegacySaveExportProgress {
  operationId: string;
}
