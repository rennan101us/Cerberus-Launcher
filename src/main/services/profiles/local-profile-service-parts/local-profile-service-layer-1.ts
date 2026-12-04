import { db, gamesSublevel, levelKeys } from "@main/level";
import type { LocalProfile, LocalProfileGameState, LocalProfilesState, UserPreferences, StoreAccountsState } from "@types";
import { PROFILES_KEY, ACTIVE_PROFILE_KEY, profilePrefsKey, profileGamesKey, DEFAULT_COLORS } from "./local-profile-service-shared";

export class LocalProfileServiceImplLayer1 {
  protected async readProfiles(): Promise<LocalProfile[]> {
    try {
      const list = (await db.get<string, LocalProfile[]>(PROFILES_KEY, {
        valueEncoding: "json",
      })) as LocalProfile[];
      if (Array.isArray(list) && list.length > 0) return list;
    } catch {
      // not initialized yet
    }
    return [];
  }

  protected async writeProfiles(profiles: LocalProfile[]): Promise<void> {
    await db.put(PROFILES_KEY, profiles, { valueEncoding: "json" });
  }

  protected async snapshotCurrentProfile(profileId: string): Promise<void> {
    try {
      const prefs = await db.get<string, UserPreferences | null>(
        levelKeys.userPreferences,
        { valueEncoding: "json" }
      );
      if (prefs) {
        await db.put(profilePrefsKey(profileId), prefs, {
          valueEncoding: "json",
        });
      }
    } catch {
      // ignore
    }

    const games = await gamesSublevel.values().all();
    const stateMap: Record<string, LocalProfileGameState> = {};
    for (const game of games) {
      const key = levelKeys.game(game.shop, game.objectId);
      stateMap[key] = {
        favorite: Boolean(game.favorite),
        isPinned: Boolean(game.isPinned),
        isConcealed: Boolean(game.isConcealed),
        playTimeInMilliseconds: game.playTimeInMilliseconds ?? 0,
        lastTimePlayed: game.lastTimePlayed ?? null,
        unlockedAchievementCount: game.unlockedAchievementCount ?? 0,
        collectionIds: game.collectionIds ?? [],
        ownerProfileId: profileId,
        shared: true,
      };
    }
    await db.put(profileGamesKey(profileId), stateMap, {
      valueEncoding: "json",
    });
  }

  protected async ensureInitialized(): Promise<LocalProfilesState> {
    let profiles = await this.readProfiles();
    let activeId = "default";
    try {
      const savedActive = await db.get<string, string>(ACTIVE_PROFILE_KEY, {
        valueEncoding: "json",
      });
      if (savedActive) activeId = savedActive;
    } catch {
      // default
    }

    if (profiles.length === 0) {
      let currentName = "Jogador 1";
      try {
        const prefs = await db.get<string, UserPreferences | null>(
          levelKeys.userPreferences,
          { valueEncoding: "json" }
        );
        if (prefs?.playerName?.trim()) currentName = prefs.playerName.trim();
      } catch {
        // ignore
      }

      const now = Date.now();
      const defaultProfile: LocalProfile = {
        id: "default",
        name: currentName,
        avatarColor: DEFAULT_COLORS[0],
        shareGamesByDefault: true,
        primaryStoreAccounts: {},
        createdAt: now,
        updatedAt: now,
      };
      profiles = [defaultProfile];
      activeId = "default";
      await this.writeProfiles(profiles);
      await db.put(ACTIVE_PROFILE_KEY, activeId, { valueEncoding: "json" });
      await this.snapshotCurrentProfile(activeId);
    }

    if (!profiles.some((p) => p.id === activeId)) {
      activeId = profiles[0].id;
      await db.put(ACTIVE_PROFILE_KEY, activeId, { valueEncoding: "json" });
    }

    // Older installs displayed the default profile's store avatar implicitly.
    // Capture it once on its owner before any profile switch changes accounts.
    const legacyProfile = profiles.find((profile) => profile.id === "default" && profile.avatarUrl === undefined);
    if (legacyProfile && activeId === legacyProfile.id) {
      const accounts = await db.get<string, StoreAccountsState>(levelKeys.storeAccounts, { valueEncoding: "json" }).catch(() => null);
      const prefs = await db.get<string, UserPreferences>(levelKeys.userPreferences, { valueEncoding: "json" }).catch(() => null);
      legacyProfile.avatarUrl = prefs?.profileAvatarSource === "epic"
        ? accounts?.epic?.avatarUrl || accounts?.steam?.avatarUrl || null
        : accounts?.steam?.avatarUrl || accounts?.epic?.avatarUrl || null;
      await this.writeProfiles(profiles);
    }

    return { activeProfileId: activeId, profiles };
  }
}
