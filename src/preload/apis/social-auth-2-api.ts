import { ipcRenderer } from "electron";
import type { GameShop, UserFriend } from "@types";

export const socialAuth2Api = {
  controllersSetGameProfiles: (
    shop: GameShop,
    objectId: string,
    controllerProfileId: string | null,
    playerProfileIds: Record<string, string> | null
  ) =>
    ipcRenderer.invoke(
      "controllersSetGameProfiles",
      shop,
      objectId,
      controllerProfileId,
      playerProfileIds
    ),
  localProfilesGetState: () => ipcRenderer.invoke("localProfilesGetState"),
  localProfilesCreate: (input: unknown) =>
    ipcRenderer.invoke("localProfilesCreate", input),
  localProfilesUpdate: (id: string, patch: unknown) =>
    ipcRenderer.invoke("localProfilesUpdate", id, patch),
  localProfilesDelete: (id: string) =>
    ipcRenderer.invoke("localProfilesDelete", id),
  localProfilesSwitch: (id: string) =>
    ipcRenderer.invoke("localProfilesSwitch", id),
  onLocalProfileChanged: (cb: (profile: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, profile: unknown) =>
      cb(profile);
    ipcRenderer.on("on-local-profile-changed", listener);
    return () => ipcRenderer.removeListener("on-local-profile-changed", listener);
  },
  socialGetUserStatus: () => ipcRenderer.invoke("socialGetUserStatus"),
  socialSetUserStatus: (status: import("@types").UserPresenceStatus) =>
    ipcRenderer.invoke("socialSetUserStatus", status),
  socialGetFriends: () => ipcRenderer.invoke("socialGetFriends"),
  socialGetConversations: () => ipcRenderer.invoke("socialGetConversations"),
  socialGetMessages: (
    friendId: string,
    params?: { before?: number; take?: number }
  ) => ipcRenderer.invoke("socialGetMessages", friendId, params),
  socialSendMessage: (friendId: string, body: string) =>
    ipcRenderer.invoke("socialSendMessage", friendId, body),
  socialSendTyping: (friendId: string) =>
    ipcRenderer.invoke("socialSendTyping", friendId),
  socialMarkRead: (friendId: string) =>
    ipcRenderer.invoke("socialMarkRead", friendId),
  socialAddFriend: (provider: import("@types").StoreProvider, query: string) =>
    ipcRenderer.invoke("socialAddFriend", provider, query),
  socialRespondFriendRequest: (friendId: string, accept: boolean) =>
    ipcRenderer.invoke("socialRespondFriendRequest", friendId, accept),
  socialRemoveFriend: (friendId: string) =>
    ipcRenderer.invoke("socialRemoveFriend", friendId),
  socialSendGameInvite: (payload: import("@types").SocialSendInvitePayload) =>
    ipcRenderer.invoke("socialSendGameInvite", payload),
  socialAcceptGameInvite: (invite: import("@types").SocialGameInvite) =>
    ipcRenderer.invoke("socialAcceptGameInvite", invite),
  socialGetInvitableGames: (provider: import("@types").StoreProvider) =>
    ipcRenderer.invoke("socialGetInvitableGames", provider),
  socialStartVoiceCall: (friendId: string) =>
    ipcRenderer.invoke("socialStartVoiceCall", friendId),
  onSocialGameInvite: (
    cb: (payload: {
      friend: UserFriend;
      invite: import("@types").SocialGameInvite;
      message: import("@types").ChatMessageDto;
    }) => void
  ) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: {
        friend: UserFriend;
        invite: import("@types").SocialGameInvite;
        message: import("@types").ChatMessageDto;
      }
    ) => cb(payload);
    ipcRenderer.on("on-social-game-invite", listener);
    return () => ipcRenderer.removeListener("on-social-game-invite", listener);
  },
  getAnkerGamesAuthStatus: () =>
    ipcRenderer.invoke("getAnkerGamesAuthStatus") as Promise<{
      connected: boolean;
      hasCloudflareClearance: boolean;
    }>,
};
