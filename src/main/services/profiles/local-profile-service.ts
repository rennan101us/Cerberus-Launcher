import crypto from "node:crypto";
import { db, gamesSublevel, levelKeys } from "@main/level";
import type { CreateLocalProfileInput, LocalProfile, LocalProfileGameState, LocalProfilesState, UpdateLocalProfileInput, UserPreferences } from "@types";
import { LocalProfileServiceImplLayer1 } from "./local-profile-service-parts/local-profile-service-layer-1";
import { ACTIVE_PROFILE_KEY, profilePrefsKey, profileGamesKey, MAX_LOCAL_PROFILES, DEFAULT_COLORS } from "./local-profile-service-parts/local-profile-service-shared";
export * from "./local-profile-service-parts/local-profile-service-shared";

export class LocalProfileServiceImpl extends LocalProfileServiceImplLayer1 {
  protected async applyProfileState(profile: LocalProfile): Promise<void> {
    // 1. Restore userPreferences for this profile
    let appliedPrefs: UserPreferences | null = null;
    try {
      const savedPrefs = await db.get<string, UserPreferences | null>(
        profilePrefsKey(profile.id),
        { valueEncoding: "json" }
      );
      if (savedPrefs) {
        appliedPrefs = { ...savedPrefs, playerName: profile.name };
        await db.put(levelKeys.userPreferences, appliedPrefs, {
          valueEncoding: "json",
        });
      } else {
        const currentPrefs = await db
          .get<string, UserPreferences | null>(levelKeys.userPreferences, {
            valueEncoding: "json",
          })
          .catch(() => null);
        appliedPrefs = { ...(currentPrefs ?? {}), playerName: profile.name };
        await db.put(levelKeys.userPreferences, appliedPrefs, {
          valueEncoding: "json",
        });
      }
    } catch {
      // ignore
    }

    // 2. Restore per-profile game states (favorites, playtime, achievements, collections)
    let savedGames: Record<string, LocalProfileGameState> = {};
    try {
      savedGames =
        (await db.get<string, Record<string, LocalProfileGameState>>(
          profileGamesKey(profile.id),
          { valueEncoding: "json" }
        )) ?? {};
    } catch {
      savedGames = {};
    }

    const allGames = await gamesSublevel.values().all();
    for (const game of allGames) {
      const key = levelKeys.game(game.shop, game.objectId);
      const st = savedGames[key];
      await gamesSublevel.put(key, {
        ...game,
        favorite: st?.favorite ?? false,
        isPinned: st?.isPinned ?? false,
        isConcealed: st?.isConcealed ?? false,
        playTimeInMilliseconds: st?.playTimeInMilliseconds ?? 0,
        lastTimePlayed: st?.lastTimePlayed
          ? new Date(st.lastTimePlayed)
          : null,
        unlockedAchievementCount: st?.unlockedAchievementCount ?? 0,
        collectionIds: st?.collectionIds ?? [],
      });
    }

    // 3. Apply primary store accounts if configured on profile
    if (profile.primaryStoreAccounts) {
      try {
        const { StoreAccountStorage } = await import(
          "@main/services/stores/store-account-storage"
        );
        const storage = new StoreAccountStorage();
        const data = storage.load();
        const links = profile.primaryStoreAccounts;
        const matchId = (acc: unknown, target: string) => {
          const rec = acc as Record<string, unknown>;
          return (
            rec.accountId === target ||
            rec.steamId64 === target ||
            rec.userId === target ||
            rec.gamertag === target ||
            rec.displayName === target
          );
        };
        if (links.steam && Array.isArray(data.steamAccounts)) {
          const idx = data.steamAccounts.findIndex((a) =>
            matchId(a, links.steam!)
          );
          if (idx > 0) {
            const [picked] = data.steamAccounts.splice(idx, 1);
            data.steamAccounts.unshift(picked);
            data.steam = picked;
          }
        }
        if (links.epic && Array.isArray(data.epicAccounts)) {
          const idx = data.epicAccounts.findIndex((a) =>
            matchId(a, links.epic!)
          );
          if (idx > 0) {
            const [picked] = data.epicAccounts.splice(idx, 1);
            data.epicAccounts.unshift(picked);
            data.epic = picked;
          }
        }
        if (links.gog && Array.isArray(data.gogAccounts)) {
          const idx = data.gogAccounts.findIndex((a) => matchId(a, links.gog!));
          if (idx > 0) {
            const [picked] = data.gogAccounts.splice(idx, 1);
            data.gogAccounts.unshift(picked);
            data.gog = picked;
          }
        }
        if (links.xbox && Array.isArray(data.xboxAccounts)) {
          const idx = data.xboxAccounts.findIndex((a) =>
            matchId(a, links.xbox!)
          );
          if (idx > 0) {
            const [picked] = data.xboxAccounts.splice(idx, 1);
            data.xboxAccounts.unshift(picked);
            data.xbox = picked;
          }
        }
        if (links.luna && Array.isArray(data.lunaAccounts)) {
          const idx = data.lunaAccounts.findIndex((a) =>
            matchId(a, links.luna!)
          );
          if (idx > 0) {
            const [picked] = data.lunaAccounts.splice(idx, 1);
            data.lunaAccounts.unshift(picked);
            data.luna = picked;
          }
        }
        storage.save(data);
      } catch {
        // ignore store account sync errors
      }
    }

    // 4. Notify windows and invalidate friends cache
    try {
      const { WindowManager } = await import("@main/services");
      if (appliedPrefs) {
        WindowManager.sendToAppWindows(
          "on-user-preferences-updated",
          appliedPrefs
        );
      }
      WindowManager.sendToAppWindows("on-local-profile-changed", profile);
      WindowManager.sendToAppWindows("on-store-accounts-updated");
    } catch {
      // ignore
    }
  }

  public async getState(): Promise<LocalProfilesState> {
    return this.ensureInitialized();
  }

  public async createProfile(
    input: CreateLocalProfileInput
  ): Promise<LocalProfilesState> {
    const state = await this.ensureInitialized();
    if (state.profiles.length >= MAX_LOCAL_PROFILES) {
      throw new Error(
        `Limite máximo de ${MAX_LOCAL_PROFILES} perfis atingido.`
      );
    }
    const now = Date.now();
    const profile: LocalProfile = {
      id: crypto.randomUUID(),
      name: input.name.trim() || `Perfil ${state.profiles.length + 1}`,
      avatarColor:
        input.avatarColor ||
        DEFAULT_COLORS[state.profiles.length % DEFAULT_COLORS.length],
      avatarUrl: input.avatarUrl ?? null,
      shareGamesByDefault: input.shareGamesByDefault ?? true,
      primaryStoreAccounts: input.primaryStoreAccounts ?? {},
      createdAt: now,
      updatedAt: now,
    };
    const nextProfiles = [...state.profiles, profile];
    await this.writeProfiles(nextProfiles);
    return { activeProfileId: state.activeProfileId, profiles: nextProfiles };
  }

  public async updateProfile(
    id: string,
    patch: UpdateLocalProfileInput
  ): Promise<LocalProfilesState> {
    const state = await this.ensureInitialized();
    const nextProfiles = state.profiles.map((p) =>
      p.id === id
        ? {
            ...p,
            ...patch,
            name: patch.name !== undefined ? patch.name.trim() || p.name : p.name,
            updatedAt: Date.now(),
          }
        : p
    );
    await this.writeProfiles(nextProfiles);

    if (id === state.activeProfileId) {
      const updated = nextProfiles.find((p) => p.id === id);
      if (updated) await this.applyProfileState(updated);
    }

    return { activeProfileId: state.activeProfileId, profiles: nextProfiles };
  }

  public async deleteProfile(id: string): Promise<LocalProfilesState> {
    const state = await this.ensureInitialized();
    if (state.profiles.length <= 1) {
      throw new Error("Não é possível excluir o único perfil existente.");
    }
    const nextProfiles = state.profiles.filter((p) => p.id !== id);
    await this.writeProfiles(nextProfiles);

    let nextActiveId = state.activeProfileId;
    if (state.activeProfileId === id) {
      nextActiveId = nextProfiles[0].id;
      await db.put(ACTIVE_PROFILE_KEY, nextActiveId, { valueEncoding: "json" });
      await this.applyProfileState(nextProfiles[0]);
    }
    return { activeProfileId: nextActiveId, profiles: nextProfiles };
  }

  public async switchProfile(id: string): Promise<LocalProfilesState> {
    const state = await this.ensureInitialized();
    const target = state.profiles.find((p) => p.id === id);
    if (!target) throw new Error("Perfil não encontrado.");

    if (state.activeProfileId !== id) {
      await this.snapshotCurrentProfile(state.activeProfileId);
      await db.put(ACTIVE_PROFILE_KEY, id, { valueEncoding: "json" });
      await this.applyProfileState(target);
    }

    return { activeProfileId: id, profiles: state.profiles };
  }
}

export const LocalProfileService = new LocalProfileServiceImpl();
