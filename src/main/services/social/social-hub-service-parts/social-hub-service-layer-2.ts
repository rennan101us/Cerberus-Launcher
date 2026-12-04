import fs from "node:fs";
import type { ChatMessageDto, SocialGameInvite, SocialInvitableGame, SocialSendInvitePayload, StoreProvider, UserPresenceStatus } from "@types";
import { gamesSublevel, levelKeys } from "@main/level";
import { launchGame } from "@main/helpers/launch-game";
import { logger } from "@main/services/logger";
import { WindowManager } from "@main/services/window-manager";
import { SteamSocialService } from "../steam-social-service";
import { EpicSocialService } from "../epic-social-service";
import { DiscordRpcService } from "../discord-rpc-service";
import { SocialChatStore } from "../social-chat-store";
import { SocialHubServiceImplLayer1 } from "./social-hub-service-layer-1";

export class SocialHubServiceImplLayer2 extends SocialHubServiceImplLayer1 {
  public async broadcastGamePresence(
    game: {
      title: string;
      appId?: string | number | null;
      coverImageUrl?: string | null;
      startedAt?: number;
    } | null
  ): Promise<void> {
    try {
      await this.initialize();
      if (game) {
        const numAppId =
          typeof game.appId === "number"
            ? game.appId
            : typeof game.appId === "string" && /^\d+$/.test(game.appId)
              ? parseInt(game.appId, 10)
              : null;

        if (numAppId) {
          SteamSocialService.setPlayingApp(numAppId);
        } else {
          SteamSocialService.setPlayingCustomGame(game.title);
        }

        await EpicSocialService.setPlayingGame(game.title);
        await DiscordRpcService.setActivity({
          title: game.title,
          coverImageUrl: game.coverImageUrl,
          startedAt: game.startedAt,
        });
      } else {
        SteamSocialService.setPlayingApp(null);
        await EpicSocialService.setPlayingGame(null);
        await DiscordRpcService.clearActivity();
      }
    } catch (err) {
      logger.warn("[SocialHub] broadcastGamePresence failed", err);
    }
  }

  public async setUserStatus(status: UserPresenceStatus): Promise<boolean> {
    this.storage.setSocialUserPresence(status);
    await this.initialize();
    const [steamRes, epicRes] = await Promise.allSettled([
      SteamSocialService.setUserStatus(status),
      EpicSocialService.setUserStatus(status),
    ]);
    const ok =
      (steamRes.status === "fulfilled" && steamRes.value) ||
      (epicRes.status === "fulfilled" && epicRes.value);
    WindowManager.sendToAppWindows("on-user-status-changed", status);
    return ok;
  }

  public async addFriend(
    provider: StoreProvider,
    query: string
  ): Promise<void> {
    await this.initialize();
    if (provider === "steam") {
      await SteamSocialService.addFriend(query);
    } else {
      await EpicSocialService.addFriendByDisplayName(query);
    }
    this.broadcastFriends();
  }

  public async respondFriendRequest(
    friendId: string,
    accept: boolean
  ): Promise<void> {
    await this.initialize();
    if (friendId.startsWith("steam:")) {
      await SteamSocialService.respondFriendRequest(
        friendId.slice("steam:".length),
        accept
      );
    } else if (friendId.startsWith("epic:")) {
      await EpicSocialService.respondFriendRequest(
        friendId.slice("epic:".length),
        accept
      );
    }
    this.broadcastFriends();
  }

  public async removeFriend(friendId: string): Promise<void> {
    await this.initialize();
    if (friendId.startsWith("steam:")) {
      await SteamSocialService.removeFriend(friendId.slice("steam:".length));
    } else if (friendId.startsWith("epic:")) {
      await EpicSocialService.removeFriend(friendId.slice("epic:".length));
    }
    this.broadcastFriends();
  }

  public async sendGameInvite(
    payload: SocialSendInvitePayload
  ): Promise<ChatMessageDto> {
    await this.initialize();
    const { friendId, objectId, gameTitle, lobbyId, connectString } = payload;

    let resolvedTitle = gameTitle;
    if (!resolvedTitle && payload.gameShop && objectId) {
      const g = await gamesSublevel
        .get(levelKeys.game(payload.gameShop, objectId))
        .catch(() => null);
      resolvedTitle = g?.title;
    }

    if (friendId.startsWith("steam:")) {
      const msg = await SteamSocialService.sendGameInvite({
        steamId64: friendId.slice("steam:".length),
        appId: objectId,
        gameTitle:
          resolvedTitle || (objectId ? `Steam App ${objectId}` : "Jogo Steam"),
        lobbyId,
        connectString,
      });
      WindowManager.sendToAppWindows("on-chat-message", {
        friendId,
        message: msg,
      });
      return msg;
    }

    if (friendId.startsWith("epic:")) {
      const msg = await EpicSocialService.sendGameInvite({
        targetAccountId: friendId.slice("epic:".length),
        appId: objectId,
        gameTitle: resolvedTitle || objectId || "Jogo Epic",
      });
      WindowManager.sendToAppWindows("on-chat-message", {
        friendId,
        message: msg,
      });
      return msg;
    }

    throw new Error("Provedor inválido para convite.");
  }

  public async acceptGameInvite(
    invite: SocialGameInvite
  ): Promise<{ launched: boolean; navigatedTo?: string }> {
    const games = await gamesSublevel.iterator().all();

    let matched = games.find(
      ([, g]) =>
        !g.isDeleted &&
        invite.appId &&
        (g.objectId === invite.appId ||
          g.catalogueGame?.objectId === invite.appId)
    )?.[1];

    if (!matched && invite.gameTitle) {
      const target = invite.gameTitle.trim().toLowerCase();
      matched = games.find(
        ([, g]) => !g.isDeleted && g.title.trim().toLowerCase() === target
      )?.[1];
    }

    await SocialChatStore.updateInviteStatus(
      invite.inviterId,
      invite.id,
      "accepted"
    ).catch(() => {});

    if (matched?.executablePath && fs.existsSync(matched.executablePath)) {
      const extraArgs: string[] = [];
      if (invite.lobbyId) {
        extraArgs.push("+connect_lobby", invite.lobbyId);
      } else if (invite.connectString) {
        extraArgs.push("+connect", invite.connectString);
      }

      await launchGame({
        shop: matched.shop,
        objectId: matched.objectId,
        executablePath: matched.executablePath,
        launchOptions: matched.launchOptions,
        extraArgs: extraArgs.length > 0 ? extraArgs : undefined,
      });
      return { launched: true };
    }

    if (invite.appId) {
      const shop = invite.provider;
      const route = `/game/${shop}/${invite.appId}?title=${encodeURIComponent(
        invite.gameTitle
      )}`;
      WindowManager.focusMainWindowAndNavigate(route);
      return { launched: false, navigatedTo: route };
    }

    return { launched: false };
  }

  public async getInvitableGames(
    provider: StoreProvider
  ): Promise<SocialInvitableGame[]> {
    const { launchedGamePids } = await import(
      "@main/services/launched-game-pids"
    );
    const list: SocialInvitableGame[] = [];

    for await (const [key, game] of gamesSublevel.iterator()) {
      if (game.isDeleted) continue;
      if (game.shop !== provider) continue;
      const isRunning = launchedGamePids.has(key);
      const isInstalled = Boolean(
        game.executablePath && fs.existsSync(game.executablePath)
      );
      if (!isRunning && !isInstalled) continue;
      list.push({
        shop: game.shop,
        objectId: game.objectId,
        title: game.title,
        iconUrl: game.iconUrl,
        isRunning,
        isInstalled,
      });
    }

    list.sort((a, b) => {
      if (a.isRunning !== b.isRunning) return a.isRunning ? -1 : 1;
      return a.title.localeCompare(b.title);
    });
    return list;
  }
}
