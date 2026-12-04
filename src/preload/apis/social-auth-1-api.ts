import { ipcRenderer } from "electron";
import type { UpdateProfileRequest, FriendRequestSync, FriendPresenceSync, Notification, NotificationSync, CerberusAnnouncement, UserFriend, FriendsSnapshot, ChatAttachmentUploadProgress, ChatAttachmentUploadRequest, ChatMessageRejectedSync, ChatMessageSync, ChatMessageVisibilitySync, ChatReactionSync, ChatTypingSync, ChatUnreadState, ChatWindowState, PendingChatFriend } from "@types";

export const socialAuth1Api = {
  updateProfile: (updateProfile: UpdateProfileRequest) =>
    ipcRenderer.invoke("updateProfile", updateProfile),
  getProfileImageMetadata: (imagePath: string) =>
    ipcRenderer.invoke("getProfileImageMetadata", imagePath),
  processProfileImage: (imagePath: string) =>
    ipcRenderer.invoke("processProfileImage", imagePath),
  cropProfileImage: (
    imagePath: string,
    params: {
      left: number;
      top: number;
      width: number;
      height: number;
      outputWidth: number;
      outputHeight: number;
      rotation?: number;
    }
  ) => ipcRenderer.invoke("cropProfileImage", imagePath, params),
  onSyncFriendRequests: (cb: (friendRequests: FriendRequestSync) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      friendRequests: FriendRequestSync
    ) => cb(friendRequests);
    ipcRenderer.on("on-sync-friend-requests", listener);
    return () =>
      ipcRenderer.removeListener("on-sync-friend-requests", listener);
  },
  onSyncNotificationCount: (cb: (notification: NotificationSync) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      notification: NotificationSync
    ) => cb(notification);
    ipcRenderer.on("on-sync-notification-count", listener);
    return () =>
      ipcRenderer.removeListener("on-sync-notification-count", listener);
  },
  onLeaderboardNotification: (cb: (notification: Notification) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      notification: Notification
    ) => cb(notification);
    ipcRenderer.on("on-leaderboard-notification", listener);
    return () =>
      ipcRenderer.removeListener("on-leaderboard-notification", listener);
  },
  syncFriendRequests: (friendRequestCount: number) =>
    ipcRenderer.invoke("syncFriendRequests", friendRequestCount),
  getAuth: () => ipcRenderer.invoke("getAuth"),
  minimizeAuthWindow: () => ipcRenderer.invoke("minimizeAuthWindow"),
  closeAuthWindow: () => ipcRenderer.invoke("closeAuthWindow"),
  publishNewRepacksNotification: (newRepacksCount: number) =>
    ipcRenderer.invoke("publishNewRepacksNotification", newRepacksCount),
  getLocalNotifications: () => ipcRenderer.invoke("getLocalNotifications"),
  getLocalNotificationsCount: () =>
    ipcRenderer.invoke("getLocalNotificationsCount"),
  markLocalNotificationRead: (id: string) =>
    ipcRenderer.invoke("markLocalNotificationRead", id),
  markLocalNotificationUnread: (id: string) =>
    ipcRenderer.invoke("markLocalNotificationUnread", id),
  markAllLocalNotificationsRead: () =>
    ipcRenderer.invoke("markAllLocalNotificationsRead"),
  deleteLocalNotification: (id: string) =>
    ipcRenderer.invoke("deleteLocalNotification", id),
  clearAllLocalNotifications: () =>
    ipcRenderer.invoke("clearAllLocalNotifications"),
  onCerberusAnnouncement: (cb: (announcement: CerberusAnnouncement) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      announcement: CerberusAnnouncement
    ) => cb(announcement);
    ipcRenderer.on("on-cerberus-announcement", listener);
    return () =>
      ipcRenderer.removeListener("on-cerberus-announcement", listener);
  },
  onLocalNotificationCreated: (cb: (notification: unknown) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      notification: unknown
    ) => cb(notification);
    ipcRenderer.on("on-local-notification-created", listener);
    return () =>
      ipcRenderer.removeListener("on-local-notification-created", listener);
  },
  openFriendsWindow: () => ipcRenderer.invoke("openFriendsWindow"),
  minimizeFriendsWindow: () => ipcRenderer.invoke("minimizeFriendsWindow"),
  closeFriendsWindow: () => ipcRenderer.invoke("closeFriendsWindow"),
  friendsWindowReady: () => ipcRenderer.invoke("friendsWindowReady"),
  prefetchFriends: () => ipcRenderer.invoke("prefetchFriends"),
  getFriendsSnapshot: () =>
    ipcRenderer.invoke("getFriendsSnapshot") as Promise<FriendsSnapshot | null>,
  openFriendProfileInMainWindow: (userId: string) =>
    ipcRenderer.invoke("openFriendProfileInMainWindow", userId),
  openAddFriendModalInMainWindow: () =>
    ipcRenderer.invoke("openAddFriendModalInMainWindow"),
  openChatWindow: (friend: UserFriend) =>
    ipcRenderer.invoke("openChatWindow", friend),
  minimizeChatWindow: () => ipcRenderer.invoke("minimizeChatWindow"),
  closeChatWindow: () => ipcRenderer.invoke("closeChatWindow"),
  openChatNotificationSettings: () =>
    ipcRenderer.invoke("openChatNotificationSettings"),
  consumePendingChatFriends: () =>
    ipcRenderer.invoke("consumePendingChatFriends") as Promise<
      PendingChatFriend[]
    >,
  onChatFriendsPending: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("on-chat-friends-pending", listener);
    return () =>
      ipcRenderer.removeListener("on-chat-friends-pending", listener);
  },
  setChatWindowState: (state: ChatWindowState) =>
    ipcRenderer.invoke("setChatWindowState", state),
  getChatUnreadState: () =>
    ipcRenderer.invoke("getChatUnreadState") as Promise<ChatUnreadState>,
  markChatRead: (friendId: string, seq: number) =>
    ipcRenderer.invoke("markChatRead", friendId, seq),
  refreshOfficialChat: () =>
    ipcRenderer.invoke("refreshOfficialChat") as Promise<void>,
  onChatMessage: (cb: (sync: ChatMessageSync) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      sync: ChatMessageSync
    ) => cb(sync);
    ipcRenderer.on("on-chat-message", listener);
    return () => ipcRenderer.removeListener("on-chat-message", listener);
  },
  onChatTyping: (cb: (sync: ChatTypingSync) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      sync: ChatTypingSync
    ) => cb(sync);
    ipcRenderer.on("on-chat-typing", listener);
    return () => ipcRenderer.removeListener("on-chat-typing", listener);
  },
  onChatReaction: (cb: (sync: ChatReactionSync) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      sync: ChatReactionSync
    ) => cb(sync);
    ipcRenderer.on("on-chat-reaction", listener);
    return () => ipcRenderer.removeListener("on-chat-reaction", listener);
  },
  onChatMessageVisibility: (cb: (sync: ChatMessageVisibilitySync) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      sync: ChatMessageVisibilitySync
    ) => cb(sync);
    ipcRenderer.on("on-chat-message-visibility", listener);
    return () =>
      ipcRenderer.removeListener("on-chat-message-visibility", listener);
  },
  onChatMessageRejected: (cb: (sync: ChatMessageRejectedSync) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      sync: ChatMessageRejectedSync
    ) => cb(sync);
    ipcRenderer.on("on-chat-message-rejected", listener);
    return () =>
      ipcRenderer.removeListener("on-chat-message-rejected", listener);
  },
  uploadChatAttachment: (request: ChatAttachmentUploadRequest) =>
    ipcRenderer.invoke("uploadChatAttachment", request) as Promise<{
      id: string;
    }>,
  onChatAttachmentUploadProgress: (
    cb: (progress: ChatAttachmentUploadProgress) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      progress: ChatAttachmentUploadProgress
    ) => cb(progress);
    ipcRenderer.on("on-chat-attachment-upload-progress", listener);
    return () =>
      ipcRenderer.removeListener(
        "on-chat-attachment-upload-progress",
        listener
      );
  },
  onChatMessageSound: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("on-chat-message-sound", listener);
    return () => ipcRenderer.removeListener("on-chat-message-sound", listener);
  },
  onChatUnreadUpdated: (cb: (state: ChatUnreadState) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      state: ChatUnreadState
    ) => cb(state);
    ipcRenderer.on("on-chat-unread-updated", listener);
    return () => ipcRenderer.removeListener("on-chat-unread-updated", listener);
  },
  onChatResync: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("on-chat-resync", listener);
    return () => ipcRenderer.removeListener("on-chat-resync", listener);
  },
  onOpenAddFriendModal: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("on-open-add-friend-modal", listener);
    return () =>
      ipcRenderer.removeListener("on-open-add-friend-modal", listener);
  },
  onFriendsUpdated: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("on-friends-updated", listener);
    return () => ipcRenderer.removeListener("on-friends-updated", listener);
  },
  onFriendPresence: (cb: (presence: FriendPresenceSync) => void) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      presence: FriendPresenceSync
    ) => cb(presence);
    ipcRenderer.on("on-friend-presence", listener);
    return () => ipcRenderer.removeListener("on-friend-presence", listener);
  },
  onProfileUpdated: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("on-profile-updated", listener);
    return () => ipcRenderer.removeListener("on-profile-updated", listener);
  },
  controllersSaveProfile: (
    profile: Record<string, unknown>,
    syncKeyboardGlobally?: boolean
  ) =>
    ipcRenderer.invoke("controllersSaveProfile", profile, syncKeyboardGlobally),
  controllersCreateProfile: (name: string, templateId?: string) =>
    ipcRenderer.invoke("controllersCreateProfile", name, templateId),
  controllersDuplicateProfile: (profileId: string) =>
    ipcRenderer.invoke("controllersDuplicateProfile", profileId),
  controllersDeleteProfile: (profileId: string) =>
    ipcRenderer.invoke("controllersDeleteProfile", profileId),
  controllersSetPlayerProfile: (playerSlot: number, profileId: string) =>
    ipcRenderer.invoke("controllersSetPlayerProfile", playerSlot, profileId),
};
