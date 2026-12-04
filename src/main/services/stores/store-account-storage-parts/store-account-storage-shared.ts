import { app, safeStorage } from "electron";
import path from "node:path";

export interface StoredSteamAccount {
  steamId64: string;
  accountName: string;
  displayName: string;
  avatarUrl: string | null;
  refreshToken: string;
  lastSyncAt: string | null;
  syncedGamesCount: number;
}

export interface StoredEpicAccount {
  accountId: string;
  displayName: string;
  avatarUrl?: string | null;
  lastSyncAt: string | null;
  syncedGamesCount: number;
}

export interface StoredGogAccount {
  userId: string;
  username: string;
  email?: string;
  avatarUrl?: string | null;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  lastSyncAt: string | null;
  syncedGamesCount: number;
}

export interface StoredXboxAccount {
  gamertag: string;
  userHash?: string;
  avatarUrl?: string | null;
  lastSyncAt: string | null;
  syncedGamesCount: number;
  partition?: string;
}

export interface StoredLunaAccount {
  accountName: string;
  email?: string;
  avatarUrl?: string | null;
  lastSyncAt: string | null;
  syncedGamesCount: number;
  partition?: string;
}

export interface StoredGeForceNowAccount {
  accountName: string;
  email?: string;
  avatarUrl?: string | null;
  membershipTier?: string | null;
  lastSyncAt: string | null;
  syncedGamesCount: number;
  partition?: string;
}

export interface StoredAccountsData {
  steam?: StoredSteamAccount;
  epic?: StoredEpicAccount;
  gog?: StoredGogAccount;
  xbox?: StoredXboxAccount;
  luna?: StoredLunaAccount;
  geforceNow?: StoredGeForceNowAccount;
  steamAccounts?: StoredSteamAccount[];
  epicAccounts?: StoredEpicAccount[];
  gogAccounts?: StoredGogAccount[];
  xboxAccounts?: StoredXboxAccount[];
  lunaAccounts?: StoredLunaAccount[];
  geforceNowAccounts?: StoredGeForceNowAccount[];
  cloudStreamQuality?: import("@types").CloudStreamQualityProfile;
  cloudStreamRegion?: import("@types").CloudStreamServerRegion;
  geforceNowSettings?: import("@types").GeForceNowSettings;
  socialUserPresence?: import("@types").UserPresenceStatus;
}

export interface SerializedAccountsEnvelope {
  encrypted: boolean;
  payload: string;
}

export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

export const getDefaultSafeStorage = (): SafeStorageLike | null => {
  try {
    return safeStorage ?? null;
  } catch {
    return null;
  }
};

export const getDefaultStoreAccountsFilePath = () =>
  path.join(app.getPath("userData"), "stores", "accounts.json");
