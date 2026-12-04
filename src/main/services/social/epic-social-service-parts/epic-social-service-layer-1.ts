import WebSocket from "ws";
import { randomUUID } from "node:crypto";
import type { FriendRequest, UserFriend, UserPresenceStatus } from "@types";
import { EpicStoreService } from "@main/services/stores/epic-store-service";
import { parseEpicMessageStanza, parseEpicPresenceStanza } from "../epic-xmpp-parser";
import { SocialChatStore } from "../social-chat-store";
import { EPIC_FRIENDS_BASE, EPIC_ACCOUNT_BASE } from "./epic-social-service-shared";
import type { EpicSocialEvents, EpicFriendsSummaryResponse, EpicAccountPublic } from "./epic-social-service-shared";

export class EpicSocialServiceImplLayer1 {
  protected ws: WebSocket | null = null;

  protected xmppReady = false;

  protected xmppConnecting = false;

  protected keepAliveTimer: ReturnType<typeof setInterval> | null = null;

  protected reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  protected reconnectAttempts = 0;

  protected disposed = false;

  protected streamBuffer = "";

  protected xmppStep: "init" | "sasl" | "bind" | "session" | "ready" = "init";

  protected listeners: EpicSocialEvents | null = null;

  protected readonly friendsMap = new Map<string, UserFriend>();

  protected readonly pendingRequests: FriendRequest[] = [];

  protected accountId: string | null = null;

  protected savedStatus: UserPresenceStatus = "online";

  public isXmppConnected(): boolean {
    return this.xmppReady && this.ws?.readyState === WebSocket.OPEN;
  }

  protected applyPresenceState(status: UserPresenceStatus) {
    if (!this.isXmppConnected() || !this.ws) return;
    try {
      if (status === "online") {
        this.ws.send("<presence/>");
      } else if (status === "away") {
        this.ws.send(
          "<presence><show>away</show><status>Away</status></presence>"
        );
      } else if (status === "offline") {
        this.ws.send('<presence type="unavailable"/>');
      }
    } catch {
      // ignore
    }
  }

  public setEventHandlers(handlers: EpicSocialEvents) {
    this.listeners = handlers;
  }

  public isConnected(): boolean {
    return EpicStoreService.getAccount().connected;
  }

  public getFriends(): UserFriend[] {
    return Array.from(this.friendsMap.values());
  }

  public getFriendRequests(): FriendRequest[] {
    return [...this.pendingRequests];
  }

  protected async fetchDisplayNames(
    ids: string[],
    accessToken: string
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const unique = Array.from(new Set(ids)).filter(Boolean);
    for (let i = 0; i < unique.length; i += 50) {
      const chunk = unique.slice(i, i + 50);
      const url = new URL(EPIC_ACCOUNT_BASE);
      for (const id of chunk) {
        url.searchParams.append("accountId", id);
      }
      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      }).catch(() => null);
      if (!res?.ok) continue;
      const items = (await res.json()) as EpicAccountPublic[];
      for (const acc of items) {
        if (acc?.id) {
          result.set(acc.id, acc.displayName || acc.id);
        }
      }
    }
    return result;
  }

  public async refreshFriends(): Promise<UserFriend[]> {
    const token = await EpicStoreService.getValidAccessToken();
    if (!token) {
      this.friendsMap.clear();
      this.pendingRequests.splice(0, this.pendingRequests.length);
      return [];
    }
    this.accountId = token.accountId;

    const summaryRes = await fetch(
      `${EPIC_FRIENDS_BASE}/${token.accountId}/summary`,
      {
        headers: { Authorization: `Bearer ${token.accessToken}` },
      }
    );
    if (!summaryRes.ok) {
      throw new Error(`Epic friends summary HTTP ${summaryRes.status}`);
    }

    const summary = (await summaryRes.json()) as EpicFriendsSummaryResponse;
    const friendIds = (summary.friends ?? []).map((f) => f.accountId);
    const incomingIds = (summary.incoming ?? []).map((f) => f.accountId);
    const outgoingIds = (summary.outgoing ?? []).map((f) => f.accountId);

    const names = await this.fetchDisplayNames(
      [...friendIds, ...incomingIds, ...outgoingIds],
      token.accessToken
    );

    const kept = new Set<string>();
    for (const accId of friendIds) {
      const id = `epic:${accId}`;
      kept.add(id);
      const prev = this.friendsMap.get(id);
      this.friendsMap.set(id, {
        ...(prev ?? {}),
        id,
        provider: "epic",
        externalId: accId,
        displayName: names.get(accId) || prev?.displayName || accId,
        profileImageUrl: prev?.profileImageUrl ?? null,
        currentGame: prev?.currentGame ?? null,
        isOnline: prev?.isOnline ?? false,
        personaState: prev?.personaState ?? "offline",
      });
    }

    for (const key of this.friendsMap.keys()) {
      if (!kept.has(key)) this.friendsMap.delete(key);
    }

    const nextRequests: FriendRequest[] = [
      ...incomingIds.map((accId) => ({
        id: `epic:${accId}`,
        provider: "epic" as const,
        externalId: accId,
        displayName: names.get(accId) || accId,
        profileImageUrl: null,
        type: "RECEIVED" as const,
      })),
      ...outgoingIds.map((accId) => ({
        id: `epic:${accId}`,
        provider: "epic" as const,
        externalId: accId,
        displayName: names.get(accId) || accId,
        profileImageUrl: null,
        type: "SENT" as const,
      })),
    ];

    this.pendingRequests.splice(
      0,
      this.pendingRequests.length,
      ...nextRequests
    );
    this.listeners?.onFriendsChanged();
    return this.getFriends();
  }

  protected stopKeepAlive() {
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
  }

  protected handlePresenceStanza(stanza: string) {
    const presence = parseEpicPresenceStanza(stanza);
    if (!presence || presence.accountId === this.accountId) return;

    const id = `epic:${presence.accountId}`;
    const prev = this.friendsMap.get(id);
    if (!prev) return;

    const updated: UserFriend = {
      ...prev,
      isOnline: presence.isOnline,
      personaState: !presence.isOnline
        ? "offline"
        : presence.gameTitle
          ? "in-game"
          : "online",
      richPresence: presence.statusText,
      currentGame: presence.gameTitle
        ? {
            shop: "epic",
            objectId: presence.appId || presence.gameTitle,
            title: presence.gameTitle,
            iconUrl: null,
            libraryHeroImageUrl: "",
            libraryImageUrl: "",
            logoImageUrl: "",
            logoPosition: null,
            coverImageUrl: "",
            downloadSources: [],
            sessionDurationInSeconds: 0,
          }
        : null,
      gameLobby: presence.joinable
        ? {
            appId: presence.appId ?? undefined,
            partyId: presence.partyId ?? undefined,
            joinable: true,
          }
        : null,
    };

    this.friendsMap.set(id, updated);
    this.listeners?.onPresenceUpdate(updated);
  }

  protected async handleMessageStanza(stanza: string) {
    const parsed = parseEpicMessageStanza(stanza);
    if (!parsed || parsed.kind === "unknown") return;

    const id = `epic:${parsed.fromAccountId}`;
    const friend: UserFriend = this.friendsMap.get(id) ?? {
      id,
      provider: "epic",
      externalId: parsed.fromAccountId,
      displayName: parsed.fromAccountId,
      profileImageUrl: null,
      currentGame: null,
      isOnline: true,
      personaState: "online",
    };

    const stored = await SocialChatStore.appendMessage({
      friend,
      senderId: friend.id,
      body: parsed.body,
      clientNonce: parsed.invite?.id ?? `epic-${randomUUID()}`,
      createdAt: parsed.invite?.createdAt ?? new Date().toISOString(),
      incrementUnread: true,
      invite: parsed.invite,
    });

    this.listeners?.onIncomingMessage(friend, stored);
    if (parsed.invite) {
      this.listeners?.onIncomingInvite(friend, stored);
    }
  }
}
