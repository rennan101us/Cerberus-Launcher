import SteamUser, { type SteamPersona } from "steam-user";
import type { FriendRequest, UserFriend, UserPresenceStatus } from "@types";
import { SteamStoreService } from "@main/services/stores/steam-store-service";
import { gamesSublevel, levelKeys } from "@main/level";
import { mapPersonaState, extractRichPresenceValue } from "./steam-social-service-shared";
import type { SteamSocialEvents } from "./steam-social-service-shared";

export class SteamSocialServiceImplLayer1 {
  protected static readonly steamTitleCache = new Map<number, string>();

  protected static readonly pendingTitleFetches = new Set<number>();

  protected client: SteamUser | null = null;

  protected loggedOn = false;

  protected connectingPromise: Promise<boolean> | null = null;

  protected listeners: SteamSocialEvents | null = null;

  protected readonly friendsMap = new Map<string, UserFriend>();

  protected readonly pendingRequests: FriendRequest[] = [];

  protected activeAppIds: number[] = [];

  protected savedStatus: UserPresenceStatus = "online";

  protected applyPersonaState(status: UserPresenceStatus) {
    if (!this.client || !this.loggedOn) return;
    try {
      if (status === "online") {
        this.client.setPersona(SteamUser.EPersonaState.Online);
      } else if (status === "away") {
        this.client.setPersona(SteamUser.EPersonaState.Away);
      } else if (status === "offline") {
        this.client.setPersona(SteamUser.EPersonaState.Offline);
      }
    } catch {
      // ignore
    }
  }

  protected resolveCachedGameTitle(appId: number): string | null {
    return SteamSocialServiceImplLayer1.steamTitleCache.get(appId) ?? null;
  }

  protected fetchGameTitleAsync(appId: number, friendId: string): void {
    if (
      SteamSocialServiceImplLayer1.steamTitleCache.has(appId) ||
      SteamSocialServiceImplLayer1.pendingTitleFetches.has(appId)
    ) {
      return;
    }
    SteamSocialServiceImplLayer1.pendingTitleFetches.add(appId);

    // Check local database first for fast offline/immediate resolution
    void gamesSublevel
      .get(levelKeys.game("steam", String(appId)))
      .then((localGame) => {
        if (localGame?.title) {
          SteamSocialServiceImplLayer1.steamTitleCache.set(appId, localGame.title);
          const f = this.friendsMap.get(friendId);
          if (f && f.currentGame && f.currentGame.objectId === String(appId)) {
            f.currentGame.title = localGame.title;
            if (localGame.iconUrl) f.currentGame.iconUrl = localGame.iconUrl;
            this.listeners?.onPresenceUpdate(f);
          }
        }
      })
      .catch(() => {});

    void fetch(
      `https://store.steampowered.com/api/appdetails?appids=${appId}&filters=basic`,
      { signal: AbortSignal.timeout(6000) }
    )
      .then((res) => res.json())
      .then(
        (
          data: Record<string, { success?: boolean; data?: { name?: string } }>
        ) => {
          const item = data?.[String(appId)];
          if (item?.success && item?.data?.name) {
            const realName = item.data.name.trim();
            SteamSocialServiceImplLayer1.steamTitleCache.set(appId, realName);
            const f = this.friendsMap.get(friendId);
            if (f && f.currentGame && f.currentGame.objectId === String(appId)) {
              f.currentGame.title = realName;
              this.listeners?.onPresenceUpdate(f);
            }
          }
        }
      )
      .catch(() => {})
      .finally(() => {
        SteamSocialServiceImplLayer1.pendingTitleFetches.delete(appId);
      });
  }

  public setEventHandlers(handlers: SteamSocialEvents) {
    this.listeners = handlers;
  }

  public isConnected(): boolean {
    return this.loggedOn && Boolean(this.client?.steamID);
  }

  public getSelfSteamId(): string | null {
    return (
      this.client?.steamID?.getSteamID64() ??
      SteamStoreService.getAccount().accountId ??
      null
    );
  }

  public getFriends(): UserFriend[] {
    return Array.from(this.friendsMap.values());
  }

  public getFriendByExternalId(steamId64: string): UserFriend | null {
    return this.friendsMap.get(`steam:${steamId64}`) ?? null;
  }

  public getFriendRequests(): FriendRequest[] {
    return [...this.pendingRequests];
  }

  protected personaToFriend(
    steamId64: string,
    persona?: SteamPersona
  ): UserFriend {
    const id = `steam:${steamId64}`;
    const prev = this.friendsMap.get(id);
    const stateNum = persona?.persona_state ?? (prev?.isOnline ? 1 : 0);
    const gameAppId = persona?.game_played_app_id ?? 0;
    const isOnline = stateNum !== SteamUser.EPersonaState.Offline;
    const lobbyIdRaw =
      persona?.game_lobby_id !== null && persona?.game_lobby_id !== undefined
        ? String(persona.game_lobby_id)
        : undefined;
    const lobbyId = lobbyIdRaw && lobbyIdRaw !== "0" ? lobbyIdRaw : undefined;
    const connectString =
      extractRichPresenceValue(persona?.rich_presence, "connect") ??
      extractRichPresenceValue(persona?.rich_presence, "steam_player_group");

    const cachedTitle = gameAppId
      ? this.resolveCachedGameTitle(gameAppId)
      : null;
    const resolvedTitle =
      persona?.game_name ||
      cachedTitle ||
      (gameAppId ? "Jogo Steam" : "");
    if (gameAppId && !persona?.game_name && !cachedTitle) {
      this.fetchGameTitleAsync(gameAppId, id);
    }

    const currentGame =
      gameAppId && gameAppId > 0
        ? {
            shop: "steam" as const,
            objectId: String(gameAppId),
            title: resolvedTitle,
            iconUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${gameAppId}/header.jpg`,
            libraryHeroImageUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${gameAppId}/library_hero.jpg`,
            libraryImageUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${gameAppId}/library_600x900_2x.jpg`,
            logoImageUrl: "",
            logoPosition: null,
            coverImageUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${gameAppId}/library_600x900_2x.jpg`,
            downloadSources: [],
            sessionDurationInSeconds: 0,
          }
        : null;

    const friend: UserFriend = {
      id,
      provider: "steam",
      externalId: steamId64,
      displayName: persona?.player_name || prev?.displayName || steamId64,
      profileImageUrl:
        persona?.avatar_url_medium ||
        persona?.avatar_url_icon ||
        prev?.profileImageUrl ||
        null,
      isOnline,
      personaState: mapPersonaState(stateNum, gameAppId),
      currentGame,
      richPresence: persona?.rich_presence_string ?? null,
      gameLobby:
        lobbyId || connectString
          ? {
              appId: gameAppId ? String(gameAppId) : undefined,
              lobbyId,
              connectString,
              joinable: Boolean(lobbyId || connectString),
            }
          : null,
    };

    this.friendsMap.set(id, friend);
    return friend;
  }
}
