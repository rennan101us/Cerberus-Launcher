import SteamUser, { type SteamPersona } from "steam-user";
import type { ChatMessageDto, UserFriend } from "@types";

export interface SteamSocialEvents {
  onFriendsChanged: () => void;
  onPresenceUpdate: (friend: UserFriend) => void;
  onIncomingMessage: (friend: UserFriend, message: ChatMessageDto) => void;
  onTyping: (friendId: string) => void;
  onIncomingInvite: (friend: UserFriend, message: ChatMessageDto) => void;
}

export const mapPersonaState = (
  stateNum: number | undefined,
  gameAppId: number | null | undefined
): UserFriend["personaState"] => {
  if (gameAppId && gameAppId > 0) return "in-game";
  switch (stateNum) {
    case SteamUser.EPersonaState.Online:
    case SteamUser.EPersonaState.LookingToPlay:
    case SteamUser.EPersonaState.LookingToTrade:
      return "online";
    case SteamUser.EPersonaState.Busy:
      return "busy";
    case SteamUser.EPersonaState.Away:
      return "away";
    case SteamUser.EPersonaState.Snooze:
      return "snooze";
    default:
      return "offline";
  }
};

export const extractRichPresenceValue = (
  rp: SteamPersona["rich_presence"],
  targetKey: string
): string | undefined => {
  if (!rp) return undefined;
  if (Array.isArray(rp)) {
    return rp.find((e) => e.key?.toLowerCase() === targetKey.toLowerCase())
      ?.value;
  }
  const hit = Object.entries(rp).find(
    ([k]) => k.toLowerCase() === targetKey.toLowerCase()
  );
  return hit?.[1];
};
