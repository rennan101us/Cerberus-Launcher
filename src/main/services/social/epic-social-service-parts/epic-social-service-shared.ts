import type { ChatMessageDto, UserFriend } from "@types";

export const EPIC_FRIENDS_BASE =
  "https://friends-public-service-prod.ol.epicgames.com/friends/api/v1";

export const EPIC_ACCOUNT_BASE =
  "https://account-public-service-prod.ol.epicgames.com/account/api/public/account";

export const EPIC_PARTY_BASE =
  "https://party-service-prod.ol.epicgames.com/party/api/v1";

export const EPIC_XMPP_WS_URL = "wss://xmpp-service-prod.ol.epicgames.com";

export const EPIC_XMPP_DOMAIN = "prod.ol.epicgames.com";

export interface EpicSocialEvents {
  onFriendsChanged: () => void;
  onPresenceUpdate: (friend: UserFriend) => void;
  onIncomingMessage: (friend: UserFriend, message: ChatMessageDto) => void;
  onIncomingInvite: (friend: UserFriend, message: ChatMessageDto) => void;
}

export interface EpicFriendSummaryItem {
  accountId: string;
}

export interface EpicFriendsSummaryResponse {
  friends?: EpicFriendSummaryItem[];
  incoming?: EpicFriendSummaryItem[];
  outgoing?: EpicFriendSummaryItem[];
}

export interface EpicAccountPublic {
  id: string;
  displayName?: string;
}
