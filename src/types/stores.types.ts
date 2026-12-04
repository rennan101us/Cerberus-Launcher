import type { GameShop } from "./game.types";

export type StoreProvider =
  | "steam"
  | "epic"
  | "gog"
  | "xbox"
  | "luna"
  | "geforce_now";

export interface GeForceNowSettings {
  unlockHighFpsResolution: boolean;
  autoMuteOnBlur: boolean;
  inactivityNotification: boolean;
  autoRefocusOnInactivity: boolean;
  macosAwdlAntiLag: boolean;
  serverRegion: string;
}

export interface EmbeddedCloudSessionState {
  active: boolean;
  visible: boolean;
  mode: "game" | "login";
  shop: GameShop;
  gameKey?: string;
  objectId?: string;
  title: string;
  url: string;
  isMuted: boolean;
  isFullscreen: boolean;
  awdlDisabled: boolean;
  inactivityWarning?: boolean;
  startedAt: number;
}

export type CloudStreamQualityProfile =
  | "720p60"
  | "960p60"
  | "1080p30"
  | "1080p60";

export type CloudStreamServerRegion =
  | "auto"
  | "brazilsouth"
  | "eastus"
  | "southcentralus"
  | "westus"
  | "westeurope"
  | "northeurope"
  | "japaneast"
  | "australiaeast";

export interface CloudQueueState {
  active: boolean;
  gameKey: string;
  title: string;
  shop: GameShop;
  serverRegion: CloudStreamServerRegion;
  serverRegionLabel: string;
  queuePosition?: number | null;
  estimatedWaitMinutes?: number | null;
  rawStatusText?: string;
  isReady: boolean;
  startedAt: number;
}

export type SocialFriendsFilter = "all" | "online" | "steam" | "epic";

export interface StoreAccount {
  provider: StoreProvider;
  connected: boolean;
  /** Steam: steamId64. Epic: accountId. Gog: userId. Xbox: gamertag. Luna: amazonId. */
  accountId?: string;
  accountName?: string;
  displayName?: string;
  avatarUrl?: string | null;
  lastSyncAt?: string | null;
  syncedGamesCount?: number;
  isPrimary?: boolean;
  partition?: string;
}

export interface StoreAccountsState {
  steam: StoreAccount;
  epic: StoreAccount;
  gog: StoreAccount;
  xbox?: StoreAccount;
  luna?: StoreAccount;
  geforceNow?: StoreAccount;
  steamAccounts?: StoreAccount[];
  epicAccounts?: StoreAccount[];
  gogAccounts?: StoreAccount[];
  xboxAccounts?: StoreAccount[];
  lunaAccounts?: StoreAccount[];
  geforceNowAccounts?: StoreAccount[];
}

export interface SteamLoginSessionStatus {
  sessionId: string;
  status:
    | "idle"
    | "pending"
    | "qr-ready"
    | "needs-guard"
    | "authenticated"
    | "error"
    | "expired";
  qrDataUrl?: string;
  qrChallengeUrl?: string;
  guardType?: "device-code" | "email-code" | "device-confirmation";
  guardDomain?: string;
  accountName?: string;
  steamId64?: string;
  displayName?: string;
  avatarUrl?: string | null;
  error?: string;
}

export interface StoreLibraryGame {
  provider: StoreProvider;
  /** Steam: appId. Epic: legendary app_name. */
  storeId: string;
  title: string;
  coverUrl: string | null;
  /** Local library game key when already added to the Cerberus library. */
  installed: boolean;
  playtimeMinutes?: number;
}

export type StoreDownloadStatus =
  | "preparing"
  | "downloading"
  | "needs-input"
  | "completed"
  | "error"
  | "cancelled";

export interface StoreDownloadProgress {
  provider: StoreProvider;
  storeId: string;
  title: string;
  status: StoreDownloadStatus;
  /** 0..1 */
  progress: number;
  bytesDownloaded?: number;
  fileSize?: number;
  speedBytesPerSecond?: number;
  message?: string;
  /** Present when status === "needs-input" (Steam credentials / 2FA / QR). */
  prompt?: "username" | "password" | "steam-guard" | "email-code";
  qrDataUrl?: string;
  installPath?: string;
  error?: string;
}

export interface SteamDepotLoginInput {
  username: string;
  password: string;
}

export interface SocialGameInvite {
  id: string;
  provider: StoreProvider;
  appId?: string;
  gameTitle: string;
  lobbyId?: string;
  connectString?: string;
  partyId?: string;
  inviterId: string;
  createdAt: string;
  status?: "pending" | "accepted" | "expired";
}

export interface SocialSendInvitePayload {
  friendId: string;
  gameShop?: GameShop;
  objectId?: string;
  gameTitle?: string;
  lobbyId?: string;
  connectString?: string;
}

export interface SocialInvitableGame {
  shop: GameShop;
  objectId: string;
  title: string;
  iconUrl: string | null;
  isRunning?: boolean;
  isInstalled?: boolean;
}
