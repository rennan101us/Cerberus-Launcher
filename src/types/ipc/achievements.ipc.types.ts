import type { GameShop, UserAchievement, ComparedAchievements, AchievementCustomNotificationPosition, AchievementNotificationInfo, AchievementNotificationRequest, AchievementSouvenirSyncCleanupResult, AchievementSouvenirSyncDetails, AchievementSouvenirSyncRetryResult, AchievementSouvenirSyncStatus } from "@types";

export interface AchievementsElectronApi {
  onUpdateAchievements: (
      objectId: string,
      shop: GameShop,
      cb: (achievements: UserAchievement[]) => void
    ) => () => void;
  resetGameAchievements: (shop: GameShop, objectId: string) => Promise<void>;
  getAchievementSouvenirSyncStatus: () => Promise<AchievementSouvenirSyncStatus>;
  getAchievementSouvenirSyncDetails: () => Promise<AchievementSouvenirSyncDetails>;
  retryAchievementSouvenirSync: () => Promise<AchievementSouvenirSyncRetryResult>;
  cleanupAchievementSouvenirSync: () => Promise<AchievementSouvenirSyncCleanupResult>;
  onAchievementSouvenirSyncStatus: (
      cb: (status: AchievementSouvenirSyncStatus) => void
    ) => () => void;
  onAchievementSouvenirSyncCompleted: (
      cb: (syncedCount: number) => void
    ) => () => void;
  getComparedUnlockedAchievements: (
      objectId: string,
      shop: GameShop,
      userId: string
    ) => Promise<ComparedAchievements>;
  getUnlockedAchievements: (
      objectId: string,
      shop: GameShop
    ) => Promise<UserAchievement[]>;
  deleteAchievementSouvenir: (payload: {
      souvenirId: string;
    }) => Promise<void>;
  getRetroAchievementsAchievements: (
      objectId: string,
      shop: GameShop,
      raGameId?: number
    ) => Promise<UserAchievement[] | null>;
  resetRetroAchievementsAchievements: (
      pendingSouvenirsOnly?: boolean
    ) => Promise<void>;
  openRetroAchievementsConnectionWindow: () => Promise<void>;
  minimizeRetroAchievementsConnectionWindow: () => Promise<void>;
  closeRetroAchievementsConnectionWindow: () => Promise<void>;
  completeRetroAchievementsConnectionWindow: () => Promise<void>;
  onRetroAchievementsConnected: (
      cb: () => void
    ) => () => void;
  onAchievementUnlocked: (
      cb: (suppressSound?: boolean) => void
    ) => () => void;
  onInAppAchievementUnlocked?: (
      cb: (
        position: AchievementCustomNotificationPosition,
        achievements: AchievementNotificationInfo[]
      ) => void
    ) => () => void;
  onPrepareAchievementNotification: (
      cb: (request: AchievementNotificationRequest) => void
    ) => () => void;
  onStartAchievementNotification: (
      cb: (requestId: string, visible: boolean) => void
    ) => () => void;
  achievementNotificationHostReady: () => Promise<void>;
  achievementNotificationContentReady: (requestId: string) => Promise<void>;
  achievementNotificationStarted: (requestId: string) => Promise<void>;
  achievementNotificationSoundPlayed: (
      requestId: string,
      batchId: string
    ) => Promise<void>;
  achievementNotificationFinished: (requestId: string) => Promise<void>;
  achievementNotificationFailed: (
      requestId?: string,
      reason?: string
    ) => Promise<void>;
  updateAchievementCustomNotificationWindow: () => Promise<void>;
  showAchievementTestNotification: () => Promise<void>;
  copyThemeAchievementSound: (
      themeId: string,
      sourcePath: string
    ) => Promise<void>;
  removeThemeAchievementSound: (themeId: string) => Promise<void>;
}
