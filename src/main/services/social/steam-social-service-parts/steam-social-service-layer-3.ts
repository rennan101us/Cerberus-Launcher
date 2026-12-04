import SteamUser, { type IncomingSteamFriendMessage, type SteamIDLike, type SteamPersona } from "steam-user";
import type { SocialGameInvite, UserPresenceStatus } from "@types";
import { logger } from "@main/services/logger";
import { SteamStoreService } from "@main/services/stores/steam-store-service";
import { parseSteamGameInviteFromMessage } from "../steam-invite-parser";
import { SocialChatStore } from "../social-chat-store";
import { SteamSocialServiceImplLayer2 } from "./steam-social-service-layer-2";

export class SteamSocialServiceImplLayer3 extends SteamSocialServiceImplLayer2 {
  public async connect(
    initialStatus?: UserPresenceStatus | boolean,
    forceReconnect = false
  ): Promise<boolean> {
    const isForce =
      typeof initialStatus === "boolean" ? initialStatus : forceReconnect;
    if (typeof initialStatus === "string") {
      this.savedStatus = initialStatus;
    }
    if (this.loggedOn && !isForce) return true;
    if (this.connectingPromise && !isForce) {
      return this.connectingPromise;
    }

    const refreshToken = SteamStoreService.getRefreshToken();
    if (!refreshToken) return false;

    if (isForce) {
      await this.disconnect();
    }

    this.connectingPromise = new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        this.connectingPromise = null;
        resolve(ok);
      };

      const client = new SteamUser({
        autoRelogin: true,
        enablePicsCache: false,
      });
      this.client = client;

      client.on("loggedOn", () => {
        this.loggedOn = true;
        this.applyPersonaState(this.savedStatus);

        const selfId = client.steamID?.getSteamID64();
        if (selfId) {
          void client
            .getPersonas([selfId])
            .then(({ personas }) => {
              const me = personas[selfId];
              if (me) {
                SteamStoreService.updateProfileFromPersona(
                  selfId,
                  me.player_name || selfId,
                  me.avatar_url_medium || me.avatar_url_icon || null
                );
              }
            })
            .catch(() => {});
        }
        done(true);
      });

      client.on("friendsList", () => {
        this.rebuildFriendLists();
      });

      client.on("friendRelationship", () => {
        this.rebuildFriendLists();
      });

      client.on("user", (sid: SteamIDLike, user: SteamPersona) => {
        const sid64 = sid.getSteamID64();
        const selfId = this.getSelfSteamId();
        if (sid64 === selfId) {
          SteamStoreService.updateProfileFromPersona(
            sid64,
            user.player_name || sid64,
            user.avatar_url_medium || user.avatar_url_icon || null
          );
          return;
        }
        if (
          this.client?.myFriends?.[sid64] ===
          SteamUser.EFriendRelationship.Friend
        ) {
          const updated = this.personaToFriend(sid64, user);
          this.listeners?.onPresenceUpdate(updated);
        }
      });

      client.chat.on(
        "friendMessage",
        async (msg: IncomingSteamFriendMessage) => {
          const sid64 = msg.steamid_friend.getSteamID64();
          const friend =
            this.friendsMap.get(`steam:${sid64}`) ??
            this.personaToFriend(sid64, this.client?.users?.[sid64]);
          const createdAt = (msg.server_timestamp ?? new Date()).toISOString();
          const rawText = msg.message || msg.message_no_bbcode || "";
          const dedupeKey = `steam-${sid64}-${Math.floor(
            (msg.server_timestamp?.getTime() ?? Date.now()) / 1000
          )}-${msg.ordinal}`;

          const parsed = parseSteamGameInviteFromMessage({
            rawMessage: rawText,
            senderId: friend.id,
            messageId: dedupeKey,
            createdAt,
            fallbackGameTitle: friend.currentGame?.title,
            fallbackAppId: friend.currentGame?.objectId,
          });

          const stored = await SocialChatStore.appendMessage({
            friend,
            senderId: friend.id,
            body: parsed.body,
            clientNonce: dedupeKey,
            createdAt,
            incrementUnread: true,
            invite: parsed.invite,
            dedupeKey,
          });

          this.listeners?.onIncomingMessage(friend, stored);
          if (parsed.invite) {
            this.listeners?.onIncomingInvite(friend, stored);
          }
        }
      );

      client.chat.on("friendTyping", (msg: { steamid_friend: SteamIDLike }) => {
        const sid64 = msg.steamid_friend.getSteamID64();
        this.listeners?.onTyping(`steam:${sid64}`);
      });

      client.on(
        "lobbyInvite",
        async (
          inviterID: SteamIDLike,
          lobbyID: SteamIDLike | number | string
        ) => {
          const sid64 = inviterID.getSteamID64();
          const friend =
            this.friendsMap.get(`steam:${sid64}`) ??
            this.personaToFriend(sid64, this.client?.users?.[sid64]);
          const lobbyStr = lobbyID.toString();
          const appId = friend.currentGame?.objectId;
          const title =
            friend.currentGame?.title ||
            (appId ? `Jogo Steam (${appId})` : "Jogo Steam");
          const createdAt = new Date().toISOString();
          const invId = `steam-lobby-${lobbyStr}`;

          const invite: SocialGameInvite = {
            id: invId,
            provider: "steam",
            appId,
            gameTitle: title,
            lobbyId: lobbyStr,
            inviterId: friend.id,
            createdAt,
            status: "pending",
          };

          const stored = await SocialChatStore.appendMessage({
            friend,
            senderId: friend.id,
            body: `Convite oficial para jogar ${title}`,
            clientNonce: invId,
            createdAt,
            incrementUnread: true,
            invite,
            dedupeKey: invId,
          });

          this.listeners?.onIncomingMessage(friend, stored);
          this.listeners?.onIncomingInvite(friend, stored);
        }
      );

      client.on("error", (err: Error & { eresult?: number }) => {
        logger.warn("[SteamSocial] Client error", err?.message ?? err);
        this.loggedOn = false;
        done(false);
      });

      client.on("disconnected", () => {
        this.loggedOn = false;
      });

      client.logOn({
        refreshToken,
        machineName: "Cerberus Launcher",
        logonID: Math.floor(Math.random() * 1_000_000) + 1000,
      });

      setTimeout(() => done(this.loggedOn), 15_000);
    });

    return this.connectingPromise;
  }

  public setPlayingApp(appId: number | null): void {
    if (!this.isConnected() || !this.client) return;
    if (appId && appId > 0) {
      if (!this.activeAppIds.includes(appId)) {
        this.activeAppIds = [...this.activeAppIds, appId];
      }
    } else {
      this.activeAppIds = [];
    }
    try {
      this.client.gamesPlayed(this.activeAppIds, false);
    } catch {
      // non-fatal
    }
  }

  public setPlayingCustomGame(gameTitle: string | null): void {
    if (!this.isConnected() || !this.client) return;
    try {
      if (gameTitle) {
        // Steam displays "In non-Steam game: <gameTitle>"
        (this.client as any).gamesPlayed(
          [{ game_extra_info: gameTitle }],
          false
        );
      } else {
        this.activeAppIds = [];
        this.client.gamesPlayed([], false);
      }
    } catch {
      // non-fatal
    }
  }
}
