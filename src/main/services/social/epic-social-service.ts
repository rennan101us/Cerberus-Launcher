import { randomUUID } from "node:crypto";
import type { ChatMessageDto, SocialGameInvite, UserFriend, UserPresenceStatus } from "@types";
import { EpicStoreService } from "@main/services/stores/epic-store-service";
import { escapeXml } from "./epic-xmpp-parser";
import { SocialChatStore } from "./social-chat-store";
import { EpicSocialServiceImplLayer2 } from "./epic-social-service-parts/epic-social-service-layer-2";
import { EPIC_FRIENDS_BASE, EPIC_ACCOUNT_BASE, EPIC_PARTY_BASE, EPIC_XMPP_DOMAIN } from "./epic-social-service-parts/epic-social-service-shared";
import type { EpicAccountPublic } from "./epic-social-service-parts/epic-social-service-shared";
export * from "./epic-social-service-parts/epic-social-service-shared";

export class EpicSocialServiceImpl extends EpicSocialServiceImplLayer2 {
  public async sendGameInvite(params: {
    targetAccountId: string;
    appId?: string;
    gameTitle: string;
  }): Promise<ChatMessageDto> {
    const token = await EpicStoreService.getValidAccessToken();
    if (!token) {
      throw new Error("Conta Epic Games não conectada.");
    }

    const { targetAccountId, appId, gameTitle } = params;

    // Best-effort Epic Party ping (supported when target game uses Epic Party service)
    await fetch(
      `${EPIC_PARTY_BASE}/Fortnite/user/${token.accountId}/pings/${targetAccountId}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          meta: {
            "urn:epic:invite:platformdata_s": "",
          },
        }),
      }
    ).catch(() => null);

    if (this.isXmppConnected() && this.ws) {
      const toJid = `${targetAccountId}@${EPIC_XMPP_DOMAIN}`;
      const wireText = `[Convite Epic: ${gameTitle}]${appId ? ` (App: ${appId})` : ""}`;
      this.ws.send(
        `<message to="${escapeXml(toJid)}" type="chat" id="${randomUUID()}"><body>${escapeXml(wireText)}</body></message>`
      );
    }

    const id = `epic:${targetAccountId}`;
    const friend: UserFriend = this.friendsMap.get(id) ?? {
      id,
      provider: "epic",
      externalId: targetAccountId,
      displayName: targetAccountId,
      profileImageUrl: null,
      currentGame: null,
    };

    const inviteId = `epic-out-inv-${randomUUID()}`;
    const createdAt = new Date().toISOString();
    const invite: SocialGameInvite = {
      id: inviteId,
      provider: "epic",
      appId,
      gameTitle,
      inviterId: `epic:${token.accountId}`,
      createdAt,
      status: "pending",
    };

    return SocialChatStore.appendMessage({
      friend,
      senderId: `epic:${token.accountId}`,
      body: `Convite enviado para jogar ${gameTitle}`,
      clientNonce: inviteId,
      createdAt,
      incrementUnread: false,
      invite,
    });
  }

  public async addFriendByDisplayName(displayName: string): Promise<void> {
    const token = await EpicStoreService.getValidAccessToken();
    if (!token) throw new Error("Conta Epic Games não conectada.");

    const lookupRes = await fetch(
      `${EPIC_ACCOUNT_BASE}/displayName/${encodeURIComponent(displayName.trim())}`,
      { headers: { Authorization: `Bearer ${token.accessToken}` } }
    );
    if (!lookupRes.ok) {
      throw new Error("Usuário Epic não encontrado com esse nome de exibição.");
    }
    const target = (await lookupRes.json()) as EpicAccountPublic;
    if (!target?.id) throw new Error("Conta Epic inválida.");

    const addRes = await fetch(
      `${EPIC_FRIENDS_BASE}/${token.accountId}/friends/${target.id}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token.accessToken}` },
      }
    );
    if (!addRes.ok) {
      throw new Error(`Não foi possível enviar pedido (${addRes.status}).`);
    }

    await this.refreshFriends();
  }

  public async respondFriendRequest(
    targetAccountId: string,
    accept: boolean
  ): Promise<void> {
    const token = await EpicStoreService.getValidAccessToken();
    if (!token) throw new Error("Conta Epic Games não conectada.");

    await fetch(
      `${EPIC_FRIENDS_BASE}/${token.accountId}/friends/${targetAccountId}`,
      {
        method: accept ? "POST" : "DELETE",
        headers: { Authorization: `Bearer ${token.accessToken}` },
      }
    );
    await this.refreshFriends();
  }

  public async removeFriend(targetAccountId: string): Promise<void> {
    return this.respondFriendRequest(targetAccountId, false);
  }

  public async setPlayingGame(gameTitle: string | null): Promise<boolean> {
    if (!this.isXmppConnected() || !this.ws) return false;
    try {
      if (gameTitle) {
        const payload = JSON.stringify({
          Status: `Jogando ${gameTitle}`,
          ProductName: gameTitle,
          bIsPlaying: true,
        });
        const escaped = payload
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
        this.ws.send(`<presence><status>${escaped}</status></presence>`);
      } else {
        this.ws.send("<presence/>");
      }
      return true;
    } catch {
      return false;
    }
  }

  public async setUserStatus(status: UserPresenceStatus): Promise<boolean> {
    this.savedStatus = status;
    if (!this.isXmppConnected() || !this.ws) return false;
    this.applyPresenceState(status);
    return true;
  }
}

export const EpicSocialService = new EpicSocialServiceImpl();
