import type { Subscription } from "../level.types";
import type { GameShop } from "../game.types";
import type { GameContentWarning } from "../souvenir.types";
import type { OfficialMessageDto, ChatMessageDto, UserFriend, GameRunning } from "./core-2.types";
import type { ShopAssets, UserGame } from "./core-1.types";

export interface OfficialMessagesPage {
  sender: {
    id: string;
    displayName: string;
    /* Null: the launcher shows its own logo. */
    profileImageUrl: string | null;
    isOfficial: boolean;
  };
  messages: OfficialMessageDto[];
  unreadCount: number;
  hasMoreBefore: boolean;
  nextPollSeconds: number;
}

export interface OfficialUnreadSummary {
  unreadCount: number;
  latestSeq: number | null;
  nextPollSeconds: number;
}

export interface ChatMessageSync {
  friendId: string;
  message: ChatMessageDto;
}

export interface ChatTypingSync {
  friendId: string;
}

export interface ChatReactionSync {
  friendId: string;
  seq: number;
  fromMe: boolean;
  emoji: string | null;
  updatedAt: string;
}

export interface ChatMessageVisibilitySync {
  friendId: string;
  seq: number;
  hidden: boolean;
}

export interface ChatMessageRejectedSync {
  friendId: string;
  clientNonce: string;
  reason: "blocked" | "failed";
}

export interface ChatWindowState {
  activeFriendId: string | null;
  openFriendIds: string[];
  openFriends?: UserFriend[];
}

export type SocialWindowKind = "friends" | "chat";

export interface SocialWindowsSession {
  friendsWindowOpen: boolean;
  chatFriends: UserFriend[];
  activeChatFriendId: string | null;
  topWindow: SocialWindowKind | null;
}

export interface SocialWindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type SocialWindowsBounds = Partial<
  Record<SocialWindowKind, SocialWindowBounds>
>;

export interface PendingChatFriend {
  friend: UserFriend;
  /** Opened for a message the user hasn't seen: the tab doesn't take focus. */
  isBackground: boolean;
}

export interface NotificationSync {
  notificationCount: number;
}

export interface FriendRequest {
  id: string;
  displayName: string;
  profileImageUrl: string | null;
  type: "SENT" | "RECEIVED";
  provider?: "steam" | "epic";
  externalId?: string;
}

export interface UserRelation {
  AId: string;
  BId: string;
  status: "ACCEPTED" | "PENDING";
}

export type UserProfileCurrentGame = GameRunning &
  ShopAssets & {
    sessionDurationInSeconds: number;
    isHiddenFromOthers?: boolean;
  };

export type ProfileVisibility = "PUBLIC" | "PRIVATE" | "FRIENDS";

export type SouvenirSort = "recent" | "oldest" | "rare";

export type SouvenirsHiddenReason = "FRIENDS_ONLY" | "PRIVATE" | null;

export interface Badge {
  name: string;
  title: string;
  description: string;
  badge: {
    url: string;
  };
}

export interface UserDetails {
  id: string;
  username: string;
  email: string | null;
  displayName: string;
  profileImageUrl: string | null;
  backgroundImageUrl: string | null;
  profileVisibility: ProfileVisibility;
  allowCloudGifts: boolean;
  allowLeaderboardNotifications?: boolean;
  souvenirsVisibility: ProfileVisibility;
  bio: string;
  workwondersJwt: string;
  subscription: Subscription | null;
  karma: number;
  quirks?: {
    backupsPerGameLimit: number;
  };
}

export interface ProfileAchievement {
  name: string;
  displayName: string;
  description: string;
  imageUrl: string | null;
  achievementIcon: string | null;
  unlockTime: number;
  points: number | null;
  isRare: boolean | null;
  isPlatinum: boolean;
  gameUnlockedAchievementCount: number;
  gameTotalAchievementCount: number;
  visibility?: ProfileVisibility;
  gameId: string;
  objectId: string;
  shop: GameShop;
  gameTitle: string | null;
  gameIconUrl: string | null;
  gameContentWarning?: GameContentWarning;
  gameContentDescriptorIds?: number[] | null;
  likeCount: number;
  likedByMe: boolean;
}

export interface ProfileSouvenirAchievement {
  name: string;
  displayName: string;
  description: string;
  achievementIcon: string | null;
  unlockTime: number;
  points: number | null;
  isRare: boolean | null;
  isPlatinum: boolean;
}

export interface ProfileSouvenir {
  id: string;
  imageUrl: string | null;
  capturedAt: number;
  primaryAchievementName: string;
  achievements: ProfileSouvenirAchievement[];
  visibility?: ProfileVisibility;
  gameId: string;
  objectId: string;
  shop: GameShop;
  gameTitle: string | null;
  gameIconUrl: string | null;
  gameContentWarning?: GameContentWarning;
  gameContentDescriptorIds?: number[] | null;
  likeCount: number;
  likedByMe: boolean;
}

export interface SouvenirsResponse {
  items: Array<ProfileSouvenir | ProfileAchievement>;
  total: number;
  hasReachedLimit: boolean;
  hiddenReason: SouvenirsHiddenReason;
}

export interface UserProfile {
  id: string;
  displayName: string;
  profileImageUrl: string | null;
  email: string | null;
  backgroundImageUrl: string | null;
  profileVisibility: ProfileVisibility;
  souvenirsVisibility: ProfileVisibility;
  libraryGames: UserGame[];
  recentGames: UserGame[];
  friends: UserFriend[];
  totalFriends: number;
  relation: UserRelation | null;
  currentGame: UserProfileCurrentGame | null;
  bio: string;
  hasActiveSubscription: boolean;
  canReceiveCloudGift: boolean;
  allowCloudGifts?: boolean;
  karma: number;
  quirks: {
    backupsPerGameLimit: number;
  };
  badges: string[];
  badgesDetails?: { badge: string; unlockedAt: string }[];
  hasCompletedWrapped2025: boolean;
  progress?: LevelProgress | null;
  loginStreak?: LoginStreak | null;
  /* The Hydra team's account (see UserFriend). */
  isOfficial?: boolean;
}

export interface LevelProgress {
  level: number;
  xp: number;
  xpToNextLevel: number | null;
}

export interface LoginStreak {
  current: number;
  record: number;
  hasPlayedToday: boolean;
}

export type PassiveType =
  | "session"
  | "achievement"
  | "souvenir"
  | "review"
  | "friend";

export interface PassiveProgress {
  type: PassiveType;
  xp: number;
  dailyLimit: number;
  today: number;
  pending: number;
}

export interface GamificationProgress extends LevelProgress {
  coins: number;
  cloudBoostPercent: number | null;
  loginStreak: LoginStreak;
  passives: PassiveProgress[];
}

export interface RewardProgress extends LevelProgress {
  coins: number;
}

export type MissionKind = "daily" | "weekly";

export type MissionGroup = "daily" | "medium" | "hard";

export type MissionUnit = "seconds" | "days" | "count";
