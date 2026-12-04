import type { SteamSourceLibraryGame } from "@types";
import { collectPlaytimeEntries, parseFamilyPlaytimeEntry, pickPreferredPlaytime, extractNamedArray, isRecord, readIdString, STEAM_APP_ID_PATTERN, minutesToSeconds, unixSecondsToIso } from "./steam-family-library-part-1";
import type { SteamFamilyPlaytime, SteamFamilySharedApp } from "./steam-family-library-part-1";

export const parseSteamFamilyPlaytimeByAppId = (
  payload: unknown,
  steamId64: string
): Map<string, SteamFamilyPlaytime> => {
  const playtimeByAppId = new Map<string, SteamFamilyPlaytime>();

  for (const item of collectPlaytimeEntries(payload)) {
    const parsed = parseFamilyPlaytimeEntry(item, steamId64);
    if (!parsed) continue;

    playtimeByAppId.set(
      parsed.steamAppId,
      pickPreferredPlaytime(
        playtimeByAppId.get(parsed.steamAppId),
        parsed.playtime
      )
    );
  }

  return playtimeByAppId;
};

export const parseSteamLastPlayedTimes = (
  payload: unknown
): Map<string, SteamFamilyPlaytime> => {
  const playtimeByAppId = new Map<string, SteamFamilyPlaytime>();

  for (const item of extractNamedArray(payload, "games", [
    "response",
    "games",
  ])) {
    if (!isRecord(item)) continue;

    const steamAppId =
      readIdString(item.steamAppId) ?? readIdString(item.appid);
    if (!steamAppId || !STEAM_APP_ID_PATTERN.test(steamAppId)) {
      continue;
    }

    playtimeByAppId.set(
      steamAppId,
      pickPreferredPlaytime(playtimeByAppId.get(steamAppId), {
        playTimeInSeconds:
          minutesToSeconds(item.playtime_forever) +
          minutesToSeconds(item.playtime_disconnected),
        lastPlayedAt:
          unixSecondsToIso(item.last_playtime) ??
          unixSecondsToIso(item.first_playtime),
      })
    );
  }

  return playtimeByAppId;
};

export const playtimeMapFromSharedApps = (
  familyApps: SteamFamilySharedApp[]
): Map<string, SteamFamilyPlaytime> => {
  const playtimeByAppId = new Map<string, SteamFamilyPlaytime>();

  for (const app of familyApps) {
    playtimeByAppId.set(
      app.steamAppId,
      pickPreferredPlaytime(playtimeByAppId.get(app.steamAppId), {
        playTimeInSeconds: app.playTimeInSeconds,
        lastPlayedAt: app.lastPlayedAt,
      })
    );
  }

  return playtimeByAppId;
};

export const mergeSteamFamilyPlaytimeMaps = (
  ...maps: Map<string, SteamFamilyPlaytime>[]
): Map<string, SteamFamilyPlaytime> => {
  const playtimeByAppId = new Map<string, SteamFamilyPlaytime>();

  for (const map of maps) {
    for (const [steamAppId, playtime] of map) {
      playtimeByAppId.set(
        steamAppId,
        pickPreferredPlaytime(playtimeByAppId.get(steamAppId), playtime)
      );
    }
  }

  return playtimeByAppId;
};

export const countSteamFamilyPlaytimeEntries = (
  playtimeByAppId: Map<string, SteamFamilyPlaytime>
) =>
  [...playtimeByAppId.values()].filter(
    (playtime) => playtime.playTimeInSeconds > 0
  ).length;

export const mergeSteamOwnedAndFamilyGames = (
  owned: SteamSourceLibraryGame[],
  familyApps: SteamFamilySharedApp[],
  playtimeByAppId: Map<string, SteamFamilyPlaytime>
): SteamSourceLibraryGame[] => {
  const seenAppIds = new Set<string>();
  const games: SteamSourceLibraryGame[] = [];

  for (const game of owned) {
    if (seenAppIds.has(game.steamAppId)) continue;
    seenAppIds.add(game.steamAppId);

    const extra = playtimeByAppId.get(game.steamAppId);
    if (!extra) {
      games.push(game);
      continue;
    }

    const merged = pickPreferredPlaytime(
      {
        playTimeInSeconds: game.playTimeInSeconds,
        lastPlayedAt: game.lastPlayedAt,
      },
      extra
    );

    games.push({
      ...game,
      playTimeInSeconds: merged.playTimeInSeconds,
      lastPlayedAt: merged.lastPlayedAt,
    });
  }

  for (const app of familyApps) {
    if (seenAppIds.has(app.steamAppId)) continue;
    seenAppIds.add(app.steamAppId);

    const playtime = pickPreferredPlaytime(
      {
        playTimeInSeconds: app.playTimeInSeconds,
        lastPlayedAt: app.lastPlayedAt,
      },
      playtimeByAppId.get(app.steamAppId) ?? {
        playTimeInSeconds: 0,
        lastPlayedAt: null,
      }
    );
    games.push({
      steamAppId: app.steamAppId,
      name: app.name,
      playTimeInSeconds: playtime.playTimeInSeconds,
      lastPlayedAt: playtime.lastPlayedAt,
    });
  }

  return games;
};
