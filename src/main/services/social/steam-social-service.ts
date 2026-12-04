import { type SteamOwnedApp, type SteamPersona } from "steam-user";
import { randomUUID } from "node:crypto";
import type { ChatMessageDto, SocialGameInvite, UserPresenceStatus } from "@types";
import { parseSteamGameInviteFromMessage, resolveSteamIdentifier } from "./steam-invite-parser";
import { buildCerberusInviteUrl } from "@shared";
import { SocialChatStore } from "./social-chat-store";
import { SteamSocialServiceImplLayer3 } from "./steam-social-service-parts/steam-social-service-layer-3";
export * from "./steam-social-service-parts/steam-social-service-shared";

export class SteamSocialServiceImpl extends SteamSocialServiceImplLayer3 {
  public async getOwnedApps(): Promise<SteamOwnedApp[]> {
    const ok = await this.connect();
    if (!ok || !this.client?.steamID) {
      throw new Error("Não foi possível conectar à rede Steam.");
    }
    const res = await this.client.getUserOwnedApps(this.client.steamID, {
      includeAppInfo: true,
      includePlayedFreeGames: true,
      includeFreeSub: true,
      skipUnvettedApps: false,
    });
    return res.apps ?? [];
  }

  public async sendMessage(
    steamId64: string,
    text: string
  ): Promise<ChatMessageDto> {
    if (!(await this.connect()) || !this.client) {
      throw new Error("Steam não conectada.");
    }

    const res = await this.client.chat.sendFriendMessage(steamId64, text);
    const friend =
      this.friendsMap.get(`steam:${steamId64}`) ??
      this.personaToFriend(steamId64);
    const selfId = this.getSelfSteamId() ?? "self";
    const createdAt = (res.server_timestamp ?? new Date()).toISOString();
    const dedupeKey = `steam-self-${steamId64}-${Math.floor(
      (res.server_timestamp?.getTime() ?? Date.now()) / 1000
    )}-${res.ordinal}`;

    return SocialChatStore.appendMessage({
      friend,
      senderId: `steam:${selfId}`,
      body: res.modified_message || text,
      clientNonce: dedupeKey,
      createdAt,
      incrementUnread: false,
      dedupeKey,
    });
  }

  public async sendTyping(steamId64: string): Promise<void> {
    if (!this.isConnected() || !this.client) return;
    await this.client.chat.sendFriendTyping(steamId64).catch(() => {});
  }

  public async syncFriendHistory(steamId64: string): Promise<void> {
    if (!(await this.connect()) || !this.client) return;
    const friend =
      this.friendsMap.get(`steam:${steamId64}`) ??
      this.personaToFriend(steamId64);
    const selfId = this.getSelfSteamId() ?? "";
    const hist = await this.client.chat
      .getFriendMessageHistory(steamId64, { maxCount: 40 })
      .catch(() => null);
    if (!hist?.messages?.length) return;

    const ordered = [...hist.messages].reverse();
    for (const m of ordered) {
      const sender64 = m.sender.getSteamID64();
      const createdAt = (m.server_timestamp ?? new Date()).toISOString();
      const dedupeKey = `steam-${sender64 === selfId ? "self-" + steamId64 : steamId64}-${Math.floor(
        (m.server_timestamp?.getTime() ?? Date.now()) / 1000
      )}-${m.ordinal}`;

      const parsed = parseSteamGameInviteFromMessage({
        rawMessage: m.message,
        senderId: `steam:${sender64}`,
        messageId: dedupeKey,
        createdAt,
        fallbackGameTitle: friend.currentGame?.title,
        fallbackAppId: friend.currentGame?.objectId,
      });

      await SocialChatStore.appendMessage({
        friend,
        senderId: `steam:${sender64}`,
        body: parsed.body,
        clientNonce: dedupeKey,
        createdAt,
        incrementUnread: false,
        invite: parsed.invite,
        dedupeKey,
      });
    }
  }

  public async sendGameInvite(params: {
    steamId64: string;
    appId?: string;
    gameTitle: string;
    lobbyId?: string;
    connectString?: string;
  }): Promise<ChatMessageDto> {
    if (!(await this.connect()) || !this.client) {
      throw new Error("Steam não conectada.");
    }

    const { steamId64, appId, gameTitle, lobbyId, connectString } = params;
    const friend =
      this.friendsMap.get(`steam:${steamId64}`) ??
      this.personaToFriend(steamId64);
    const selfId = this.getSelfSteamId() ?? "self";
    const userPersona = this.client.users?.[selfId] as
      | (SteamPersona & { game_lobby_id?: string | bigint })
      | undefined;
    const detectedLobbyId =
      lobbyId ||
      (userPersona?.game_lobby_id
        ? String(userPersona.game_lobby_id)
        : undefined);

    const cerbLink = buildCerberusInviteUrl({
      shop: "steam",
      objectId: appId || "steam-app",
      title: gameTitle,
      lobbyId: detectedLobbyId,
      connectString,
    });

    let sentViaUnified = false;
    if (appId && detectedLobbyId && this.client._sendUnified) {
      sentViaUnified = await new Promise<boolean>((resolve) => {
        try {
          this.client!._sendUnified!(
            "FriendMessages.SendMessage#1",
            {
              steamid: steamId64,
              chat_entry_type: 1,
              message: `[lobbyinvite appid=${appId} lobbyid=${detectedLobbyId}][/lobbyinvite]`,
              contains_bbcode: true,
            },
            () => resolve(true)
          );
          setTimeout(() => resolve(true), 2000);
        } catch {
          resolve(false);
        }
      });
    }

    if (!sentViaUnified) {
      let wireText = `[Convite de jogo: ${gameTitle}]`;
      if (appId && detectedLobbyId) {
        wireText = `steam://joinlobby/${appId}/${detectedLobbyId}/${selfId}`;
      } else if (appId) {
        wireText = `[Convite de jogo: ${gameTitle}] steam://run/${appId} ${cerbLink}`;
      } else {
        wireText = `[Convite de jogo: ${gameTitle}] ${cerbLink}`;
      }
      await this.client.chat
        .sendFriendMessage(steamId64, wireText, {
          containsBbCode: true,
        })
        .catch(async () => {
          // Fallback without BBCode if rejected
          await this.client?.chat.sendFriendMessage(steamId64, wireText);
        });
    }

    const inviteId = `steam-out-inv-${randomUUID()}`;
    const createdAt = new Date().toISOString();
    const invite: SocialGameInvite = {
      id: inviteId,
      provider: "steam",
      appId,
      gameTitle,
      lobbyId,
      connectString,
      inviterId: `steam:${selfId}`,
      createdAt,
      status: "pending",
    };

    return SocialChatStore.appendMessage({
      friend,
      senderId: `steam:${selfId}`,
      body: `Convite enviado para jogar ${gameTitle}`,
      clientNonce: inviteId,
      createdAt,
      incrementUnread: false,
      invite,
    });
  }

  public async addFriend(query: string): Promise<void> {
    if (!(await this.connect()) || !this.client) {
      throw new Error("Steam não conectada.");
    }
    const steamId64 = resolveSteamIdentifier(query);
    if (!steamId64) {
      throw new Error(
        "Informe um SteamID64 válido (17 dígitos), Código de Amigo Steam ou URL do perfil."
      );
    }
    await this.client.addFriend(steamId64);
    this.rebuildFriendLists();
  }

  public async respondFriendRequest(
    steamId64: string,
    accept: boolean
  ): Promise<void> {
    if (!(await this.connect()) || !this.client) {
      throw new Error("Steam não conectada.");
    }
    if (accept) {
      await this.client.addFriend(steamId64);
    } else {
      this.client.removeFriend(steamId64);
    }
    this.rebuildFriendLists();
  }

  public async removeFriend(steamId64: string): Promise<void> {
    if (!(await this.connect()) || !this.client) return;
    this.client.removeFriend(steamId64);
    this.friendsMap.delete(`steam:${steamId64}`);
    this.rebuildFriendLists();
  }

  public async setUserStatus(status: UserPresenceStatus): Promise<boolean> {
    this.savedStatus = status;
    if (!this.client || !this.loggedOn) return false;
    this.applyPersonaState(status);
    return true;
  }
}

export const SteamSocialService = new SteamSocialServiceImpl();
