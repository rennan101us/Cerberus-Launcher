import type { GameShop, UserProfile, UpdateProfileRequest, FriendRequestSync, FriendPresenceSync, Notification, NotificationSync, CerberusAnnouncement, UserFriend, Auth, LocalNotification, ControllerProfile, ControllersState, FriendsSnapshot, ChatAttachmentUploadProgress, ChatAttachmentUploadRequest, ChatMessageRejectedSync, ChatMessageSync, ChatMessageVisibilitySync, ChatReactionSync, ChatTypingSync, ChatUnreadState, ChatWindowState, PendingChatFriend } from "@types";

export interface SocialAuthElectronApi {
  getAuth: () => Promise<Auth | null>;
  minimizeAuthWindow: () => Promise<void>;
  closeAuthWindow: () => Promise<void>;
  updateProfile: (
      updateProfile: UpdateProfileRequest
    ) => Promise<UserProfile>;
  getProfileImageMetadata: (
      path: string
    ) => Promise<{ mimeType: string | null; isAnimated: boolean }>;
  processProfileImage: (
      path: string
    ) => Promise<{ imagePath: string; mimeType: string }>;
  cropProfileImage: (
      path: string,
      params: {
        left: number;
        top: number;
        width: number;
        height: number;
        outputWidth: number;
        outputHeight: number;
        rotation?: number;
      }
    ) => Promise<{ imagePath: string }>;
  onSyncFriendRequests: (
      cb: (friendRequests: FriendRequestSync) => void
    ) => () => void;
  onSyncNotificationCount: (
      cb: (notification: NotificationSync) => void
    ) => () => void;
  onLeaderboardNotification: (
      cb: (notification: Notification) => void
    ) => () => void;
  syncFriendRequests: (friendRequestCount: number) => Promise<void>;
  publishNewRepacksNotification: (newRepacksCount: number) => Promise<void>;
  getLocalNotifications: () => Promise<LocalNotification[]>;
  getLocalNotificationsCount: () => Promise<number>;
  markLocalNotificationRead: (id: string) => Promise<void>;
  markLocalNotificationUnread: (id: string) => Promise<void>;
  markAllLocalNotificationsRead: () => Promise<void>;
  deleteLocalNotification: (id: string) => Promise<void>;
  clearAllLocalNotifications: () => Promise<void>;
  onCerberusAnnouncement: (
      cb: (announcement: CerberusAnnouncement) => void
    ) => () => void;
  onLocalNotificationCreated: (
      cb: (notification: LocalNotification) => void
    ) => () => void;
  openFriendsWindow: () => Promise<void>;
  minimizeFriendsWindow: () => Promise<void>;
  closeFriendsWindow: () => Promise<void>;
  friendsWindowReady: () => Promise<void>;
  prefetchFriends: () => Promise<void>;
  getFriendsSnapshot: () => Promise<FriendsSnapshot | null>;
  openFriendProfileInMainWindow: (userId: string) => Promise<void>;
  openAddFriendModalInMainWindow: () => Promise<void>;
  openChatWindow: (friend: UserFriend) => Promise<void>;
  minimizeChatWindow: () => Promise<void>;
  closeChatWindow: () => Promise<void>;
  openChatNotificationSettings: () => Promise<void>;
  consumePendingChatFriends: () => Promise<PendingChatFriend[]>;
  onChatFriendsPending: (cb: () => void) => () => void;
  setChatWindowState: (state: ChatWindowState) => Promise<void>;
  getChatUnreadState: () => Promise<ChatUnreadState>;
  markChatRead: (friendId: string, seq: number) => Promise<boolean>;
  refreshOfficialChat: () => Promise<void>;
  onChatMessage: (
      cb: (sync: ChatMessageSync) => void
    ) => () => void;
  onChatTyping: (
      cb: (sync: ChatTypingSync) => void
    ) => () => void;
  onChatReaction: (
      cb: (sync: ChatReactionSync) => void
    ) => () => void;
  onChatMessageVisibility: (
      cb: (sync: ChatMessageVisibilitySync) => void
    ) => () => void;
  onChatMessageRejected: (
      cb: (sync: ChatMessageRejectedSync) => void
    ) => () => void;
  uploadChatAttachment: (
      request: ChatAttachmentUploadRequest
    ) => Promise<{ id: string }>;
  onChatAttachmentUploadProgress: (
      cb: (progress: ChatAttachmentUploadProgress) => void
    ) => () => void;
  onChatMessageSound: (cb: () => void) => () => void;
  onChatUnreadUpdated: (
      cb: (state: ChatUnreadState) => void
    ) => () => void;
  onChatResync: (cb: () => void) => () => void;
  onOpenAddFriendModal: (cb: () => void) => () => void;
  onFriendsUpdated: (cb: () => void) => () => void;
  onFriendPresence: (
      cb: (presence: FriendPresenceSync) => void
    ) => () => void;
  onProfileUpdated: (cb: () => void) => () => void;
  controllersSaveProfile: (
      profile: ControllerProfile,
      syncKeyboardGlobally?: boolean
    ) => Promise<ControllersState>;
  controllersCreateProfile: (
      name: string,
      templateId?: string
    ) => Promise<{ state: ControllersState; created: ControllerProfile }>;
  controllersDuplicateProfile: (
      profileId: string
    ) => Promise<{ state: ControllersState; created: ControllerProfile }>;
  controllersDeleteProfile: (profileId: string) => Promise<ControllersState>;
  controllersSetPlayerProfile: (
      playerSlot: number,
      profileId: string
    ) => Promise<ControllersState>;
  controllersSetGameProfiles: (
      shop: GameShop,
      objectId: string,
      controllerProfileId: string | null,
      playerProfileIds: Record<string, string> | null
    ) => Promise<{
      controllerProfileId: string | null;
      playerProfileIds: Record<string, string> | null;
    }>;
  localProfilesGetState: () => Promise<import("@types").LocalProfilesState>;
  localProfilesCreate: (
      input: import("@types").CreateLocalProfileInput
    ) => Promise<import("@types").LocalProfilesState>;
  localProfilesUpdate: (
      id: string,
      patch: import("@types").UpdateLocalProfileInput
    ) => Promise<import("@types").LocalProfilesState>;
  localProfilesDelete: (
      id: string
    ) => Promise<import("@types").LocalProfilesState>;
  localProfilesSwitch: (
      id: string
    ) => Promise<import("@types").LocalProfilesState>;
  onLocalProfileChanged: (
      cb: (profile: import("@types").LocalProfile) => void
    ) => () => void;
  socialGetUserStatus: () => Promise<import("@types").UserPresenceStatus>;
  socialSetUserStatus: (
      status: import("@types").UserPresenceStatus
    ) => Promise<boolean>;
  socialGetFriends: () => Promise<import("@types").FriendsSnapshot>;
  socialGetConversations: () => Promise<
      import("@types").ChatConversationsPage
    >;
  socialGetMessages: (
      friendId: string,
      params?: { before?: number; take?: number }
    ) => Promise<import("@types").ChatMessagesPage>;
  socialSendMessage: (
      friendId: string,
      body: string
    ) => Promise<import("@types").ChatMessageDto>;
  socialSendTyping: (friendId: string) => Promise<void>;
  socialMarkRead: (
      friendId: string
    ) => Promise<import("@types").ChatUnreadState>;
  socialAddFriend: (
      provider: import("@types").StoreProvider,
      query: string
    ) => Promise<void>;
  socialRespondFriendRequest: (
      friendId: string,
      accept: boolean
    ) => Promise<void>;
  socialRemoveFriend: (friendId: string) => Promise<void>;
  socialSendGameInvite: (
      payload: import("@types").SocialSendInvitePayload
    ) => Promise<import("@types").ChatMessageDto>;
  socialAcceptGameInvite: (
      invite: import("@types").SocialGameInvite
    ) => Promise<{ launched: boolean; navigatedTo?: string }>;
  socialGetInvitableGames: (
      provider: import("@types").StoreProvider
    ) => Promise<import("@types").SocialInvitableGame[]>;
  socialStartVoiceCall: (friendId: string) => Promise<boolean>;
  onSocialGameInvite: (
      cb: (payload: {
        friend: UserFriend;
        invite: import("@types").SocialGameInvite;
        message: import("@types").ChatMessageDto;
      }) => void
    ) => () => void;
  getAnkerGamesAuthStatus: () => Promise<{
      connected: boolean;
      hasCloudflareClearance: boolean;
    }>;
  clearAgentChat: () => Promise<void>;
  setChatFloatingMode?: (enabled: boolean) => Promise<boolean>;
  isChatWindowOpen?: () => Promise<boolean>;
}
