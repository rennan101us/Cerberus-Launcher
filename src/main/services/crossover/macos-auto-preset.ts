import type {
  Game,
  MacCompatibilityReport,
  MacOSCompatibilityOptions,
} from "../../../types";

const AUTO_PRESET_TIMEOUT_MS = 3_500;

export interface AutoPresetDependencies {
  fetchReport?: (
    gameTitle: string,
    steamAppId?: string | null
  ) => Promise<MacCompatibilityReport | null>;
  persistOptions?: (
    game: Game,
    options: MacOSCompatibilityOptions
  ) => Promise<void>;
}

/**
 * Converts a MacCompatibilityReport (aggregated from MacGamingDB, CodeWeavers & AppleGamingWiki)
 * into concrete MacOSCompatibilityOptions for first-run auto-configuration.
 */
export const buildPresetFromReport = (
  report: MacCompatibilityReport,
  existing?: MacOSCompatibilityOptions
): MacOSCompatibilityOptions => {
  const recommended = report.recommendedSettings;
  const backend = recommended.graphicsBackend ?? "d3dmetal";

  return {
    ...existing,
    graphicsBackend: backend,
    syncMode: recommended.syncMode ?? "msync",
    rosettaAvx: recommended.rosettaAvx ?? true,
    highResolutionMode: existing?.highResolutionMode ?? false,
    dlssToMetalFx: existing?.dlssToMetalFx ?? backend === "d3dmetal",
    frameGeneration: existing?.frameGeneration ?? "off",
    forceVsync: existing?.forceVsync ?? false,
    gameMode: existing?.gameMode ?? true,
    translationLayer: existing?.translationLayer ?? "rosetta",
    autoPresetApplied: true,
  };
};

const withTimeout = async <T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

/**
 * Resolves and persists the optimal macOS compatibility preset for a game using
 * the 3 existing compatibility sources (MacGamingDB, CodeWeavers, AppleGamingWiki).
 * Respects manual user overrides and fails silently offline.
 */
export const resolveAutoMacOSPreset = async (
  game: Game,
  deps?: AutoPresetDependencies
): Promise<MacOSCompatibilityOptions | undefined> => {
  const existing = game.macOSCompatibility;

  // Respect explicit user configuration or already-applied auto-preset
  if (
    existing?.autoPresetApplied ||
    existing?.graphicsBackend ||
    existing?.syncMode
  ) {
    return existing;
  }

  const steamAppId = game.shop === "steam" ? game.objectId : null;
  const fetchReport =
    deps?.fetchReport ??
    (async (title: string, appId?: string | null) => {
      const compatPath = "./crossover-compatibility-service";
      const mod = await import(compatPath);
      return mod.CrossOverCompatibilityService.getGameCompatibility(
        title,
        appId
      );
    });

  try {
    const report = await withTimeout(
      fetchReport(game.title, steamAppId),
      AUTO_PRESET_TIMEOUT_MS
    );

    if (!report) {
      return existing;
    }

    const preset = buildPresetFromReport(report, existing);

    if (deps?.persistOptions) {
      await deps.persistOptions(game, preset);
    } else {
      const levelPath = "../../level";
      const { gamesSublevel, levelKeys } = await import(levelPath);
      const gameKey = levelKeys.game(game.shop, game.objectId);
      const current = await gamesSublevel.get(gameKey).catch(() => null);
      if (current) {
        await gamesSublevel.put(gameKey, {
          ...current,
          macOSCompatibility: preset,
        });
      }
    }

    return preset;
  } catch {
    return existing;
  }
};
