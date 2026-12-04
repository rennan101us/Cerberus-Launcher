import { ipcRenderer } from "electron";
import type { GameShop, UserAchievement, AchievementCustomNotificationPosition, AchievementNotificationInfo, AchievementNotificationRequest, AchievementSouvenirSyncStatus } from "@types";

export const achievementsApi = {
  onUpdateAchievements: (
    objectId: string,
    shop: GameShop,
    cb: (achievements: UserAchievement[]) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      achievements: UserAchievement[]
    ) => cb(achievements);
    ipcRenderer.on(`on-update-achievements-${objectId}-${shop}`, listener);
    return () =>
      ipcRenderer.removeListener(
        `on-update-achievements-${objectId}-${shop}`,
        listener
      );
  },
  resetGameAchievements: (shop: GameShop, objectId: string) =>
    ipcRenderer.invoke("resetGameAchievements", shop, objectId),
  getAchievementSouvenirSyncStatus: () =>
    ipcRenderer.invoke("getAchievementSouvenirSyncStatus"),
  getAchievementSouvenirSyncDetails: () =>
    ipcRenderer.invoke("getAchievementSouvenirSyncDetails"),
  retryAchievementSouvenirSync: () =>
    ipcRenderer.invoke("retryAchievementSouvenirSync"),
  cleanupAchievementSouvenirSync: () =>
    ipcRenderer.invoke("cleanupAchievementSouvenirSync"),
  onAchievementSouvenirSyncStatus: (
    cb: (status: AchievementSouvenirSyncStatus) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      status: AchievementSouvenirSyncStatus
    ) => cb(status);
    ipcRenderer.on("on-achievement-souvenir-sync-status", listener);
    return () =>
      ipcRenderer.removeListener(
        "on-achievement-souvenir-sync-status",
        listener
      );
  },
  onAchievementSouvenirSyncCompleted: (cb: (syncedCount: number) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, syncedCount: number) =>
      cb(syncedCount);
    ipcRenderer.on("on-achievement-souvenir-sync-completed", listener);
    return () =>
      ipcRenderer.removeListener(
        "on-achievement-souvenir-sync-completed",
        listener
      );
  },
  getComparedUnlockedAchievements: (
    objectId: string,
    shop: GameShop,
    userId: string
  ) =>
    ipcRenderer.invoke(
      "getComparedUnlockedAchievements",
      objectId,
      shop,
      userId
    ),
  getUnlockedAchievements: (objectId: string, shop: GameShop) =>
    ipcRenderer.invoke("getUnlockedAchievements", objectId, shop),
  deleteAchievementSouvenir: (payload: { souvenirId: string }) =>
    ipcRenderer.invoke("deleteAchievementSouvenir", payload),
  getRetroAchievementsAchievements: (
    objectId: string,
    shop: GameShop,
    raGameId: number
  ) =>
    ipcRenderer.invoke(
      "getRetroAchievementsAchievements",
      objectId,
      shop,
      raGameId
    ),
  resetRetroAchievementsAchievements: (pendingSouvenirsOnly = false) =>
    ipcRenderer.invoke(
      "resetRetroAchievementsAchievements",
      pendingSouvenirsOnly
    ),
  openRetroAchievementsConnectionWindow: () =>
    ipcRenderer.invoke("openRetroAchievementsConnectionWindow"),
  minimizeRetroAchievementsConnectionWindow: () =>
    ipcRenderer.invoke("minimizeRetroAchievementsConnectionWindow"),
  closeRetroAchievementsConnectionWindow: () =>
    ipcRenderer.invoke("closeRetroAchievementsConnectionWindow"),
  completeRetroAchievementsConnectionWindow: () =>
    ipcRenderer.invoke("completeRetroAchievementsConnectionWindow"),
  onRetroAchievementsConnected: (cb: () => void) => {
    const listener = (_event: Electron.IpcRendererEvent) => cb();
    ipcRenderer.on("on-retroachievements-connected", listener);
    return () =>
      ipcRenderer.removeListener("on-retroachievements-connected", listener);
  },
  onAchievementUnlocked: (cb: (suppressSound?: boolean) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      suppressSound?: boolean
    ) => cb(suppressSound);
    ipcRenderer.on("on-achievement-unlocked", listener);
    return () =>
      ipcRenderer.removeListener("on-achievement-unlocked", listener);
  },
  onInAppAchievementUnlocked: (
    cb: (
      position: AchievementCustomNotificationPosition,
      achievements: AchievementNotificationInfo[]
    ) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      position: AchievementCustomNotificationPosition,
      achievements: AchievementNotificationInfo[]
    ) => cb(position, achievements);
    ipcRenderer.on("on-achievement-unlocked-in-app", listener);
    return () =>
      ipcRenderer.removeListener("on-achievement-unlocked-in-app", listener);
  },
  onPrepareAchievementNotification: (
    cb: (request: AchievementNotificationRequest) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      request: AchievementNotificationRequest
    ) => cb(request);
    ipcRenderer.on("prepare-achievement-notification", listener);
    return () =>
      ipcRenderer.removeListener("prepare-achievement-notification", listener);
  },
  onStartAchievementNotification: (
    cb: (requestId: string, visible: boolean) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      requestId: string,
      visible: boolean
    ) => cb(requestId, visible);
    ipcRenderer.on("start-achievement-notification", listener);
    return () =>
      ipcRenderer.removeListener("start-achievement-notification", listener);
  },
  achievementNotificationHostReady: () =>
    ipcRenderer.invoke("achievementNotificationHostReady"),
  achievementNotificationContentReady: (requestId: string) =>
    ipcRenderer.invoke("achievementNotificationContentReady", requestId),
  achievementNotificationStarted: (requestId: string) =>
    ipcRenderer.invoke("achievementNotificationStarted", requestId),
  achievementNotificationSoundPlayed: (requestId: string, batchId: string) =>
    ipcRenderer.invoke(
      "achievementNotificationSoundPlayed",
      requestId,
      batchId
    ),
  achievementNotificationFinished: (requestId: string) =>
    ipcRenderer.invoke("achievementNotificationFinished", requestId),
  achievementNotificationFailed: (requestId?: string, reason?: string) =>
    ipcRenderer.invoke("achievementNotificationFailed", requestId, reason),
  updateAchievementCustomNotificationWindow: () =>
    ipcRenderer.invoke("updateAchievementCustomNotificationWindow"),
  showAchievementTestNotification: () =>
    ipcRenderer.invoke("showAchievementTestNotification"),
  copyThemeAchievementSound: (themeId: string, sourcePath: string) =>
    ipcRenderer.invoke("copyThemeAchievementSound", themeId, sourcePath),
  removeThemeAchievementSound: (themeId: string) =>
    ipcRenderer.invoke("removeThemeAchievementSound", themeId),
};
