import { promises as fs } from "node:fs";
import path from "node:path";
import { gamesSublevel } from "@main/level";
import type { Game } from "@types";
import { getCloudSaveRetroArchPlatform, getRetroArchRomDiscs, getRetroArchRomExtensions } from "@shared";
import { getRetroArchConfig } from "../../retroarch/retroarch-repository";
import { PLATFORM_TO_CORE } from "../../retroarch/retroarch-cores";
import { findRetroArchConfig } from "../../emulators/emulator-souvenir-config";
import { retroArchGameRawPath } from "../emulator-provider-identity";
import { createRetroArchGameSaveFileFilter, retroArchSaveStem, type RetroArchSaveConfig } from "../retroarch-save-config";
import { type RomSaveLocation } from "../retroarch-save-scanner";
import { retroArchSaveLocationsOverlap, type RetroArchSaveLayout } from "../retroarch-save-collision";
import { requireRetroArchExecutablePath } from "../retroarch-executable-guard";
import { readConfig, configuredSaveLayout, getSelectedRetroArchRom } from "./retroarch-save-provider-part-1";

export const conflictingRomStems = async (
  game: Game,
  knownConfig?: { configPath: string; baseConfig: RetroArchSaveConfig }
) => {
  const platform = getCloudSaveRetroArchPlatform(game.shop, game.platform);
  if (!platform) return new Set<string>();
  const ownStems = new Set(
    (game.discs ?? []).map((disc) => retroArchSaveStem(disc.path))
  );
  const conflicts = new Set<string>();
  if (ownStems.size === 0) return conflicts;
  const emulator = knownConfig
    ? null
    : await getRetroArchConfig().catch(() => null);
  const configPath =
    knownConfig?.configPath ??
    (emulator?.executablePath
      ? findRetroArchConfig(emulator.executablePath)
      : null);
  const baseConfig =
    knownConfig?.baseConfig ??
    (configPath ? await readConfig(configPath).catch(() => null) : null);
  const ownLayouts = new Map<string, Promise<RetroArchSaveLayout | null>>();
  const ownLayoutFor = (romPath: string) => {
    let layout = ownLayouts.get(romPath);
    if (!layout) {
      layout =
        configPath && baseConfig
          ? configuredSaveLayout(
              romPath,
              platform,
              configPath,
              baseConfig
            ).catch(() => null)
          : Promise.resolve(null);
      ownLayouts.set(romPath, layout);
    }
    return layout;
  };
  for await (const [, other] of gamesSublevel.iterator()) {
    const otherPlatform = getCloudSaveRetroArchPlatform(
      other.shop,
      other.platform
    );
    if (
      other.shop !== "launchbox" ||
      other.objectId === game.objectId ||
      other.isDeleted ||
      !otherPlatform
    ) {
      continue;
    }
    const allowedExtensions = new Set(getRetroArchRomExtensions(otherPlatform));
    for (const disc of other.discs ?? []) {
      const stem = retroArchSaveStem(disc.path);
      if (!ownStems.has(stem)) continue;
      if (
        !allowedExtensions.has(path.extname(disc.path).slice(1).toLowerCase())
      ) {
        continue;
      }
      const stat = await fs.lstat(disc.path).catch(() => null);
      if (!stat?.isFile() || stat.isSymbolicLink()) continue;
      const otherLayout =
        configPath && baseConfig
          ? await configuredSaveLayout(
              disc.path,
              otherPlatform,
              configPath,
              baseConfig
            ).catch(() => null)
          : null;
      for (const ownDisc of game.discs ?? []) {
        if (retroArchSaveStem(ownDisc.path) !== stem) continue;
        const ownLayout = await ownLayoutFor(ownDisc.path);
        if (
          !ownLayout ||
          !otherLayout ||
          retroArchSaveLocationsOverlap(ownLayout, otherLayout)
        ) {
          conflicts.add(stem);
          break;
        }
      }
    }
  }
  return conflicts;
};

export const getRetroArchGameSaveFileFilter = async (game: Game) => {
  const platform = getCloudSaveRetroArchPlatform(game.shop, game.platform);
  if (!platform) return async (_filePath: string) => false;
  const extensions = new Set(getRetroArchRomExtensions(platform));
  const conflicts = await conflictingRomStems(game);
  const candidates = (game.discs ?? [])
    .map((disc) => disc.path)
    .filter(
      (romPath) =>
        extensions.has(path.extname(romPath).slice(1).toLowerCase()) &&
        !conflicts.has(retroArchSaveStem(romPath))
    );
  return createRetroArchGameSaveFileFilter(candidates, platform);
};

export const isRetroArchGameSaveFile = async (game: Game, filePath: string) =>
  (await getRetroArchGameSaveFileFilter(game))(filePath);

export const locationsForGame = async (game: Game) => {
  const platform = getCloudSaveRetroArchPlatform(game.shop, game.platform);
  if (!platform) throw new Error("cloud_save_retroarch_platform_unknown");
  const emulator = await getRetroArchConfig();
  const executablePath = requireRetroArchExecutablePath(
    emulator.executablePath
  );
  const configPath = findRetroArchConfig(executablePath);
  if (!configPath) throw new Error("cloud_save_retroarch_config_unresolved");
  const core = PLATFORM_TO_CORE[platform];
  const installedCore = emulator.cores[core];
  if (!installedCore?.installed || !installedCore.path) {
    throw new Error("cloud_save_retroarch_core_unavailable");
  }
  const baseConfig = await readConfig(configPath);
  const allowedExtensions = new Set(getRetroArchRomExtensions(platform));
  const locations: RomSaveLocation[] = [];
  let unresolved = false;
  const activePath = await getSelectedRetroArchRom(game);
  if (!activePath) {
    throw new Error("cloud_save_retroarch_rom_missing");
  }
  for (const disc of getRetroArchRomDiscs(game.discs)) {
    const romPath = disc.path;
    const extension = path.extname(romPath).slice(1).toLowerCase();
    if (!allowedExtensions.has(extension)) {
      unresolved = true;
      continue;
    }
    const stat = await fs.lstat(romPath).catch(() => null);
    if (!stat?.isFile() || stat.isSymbolicLink()) {
      unresolved = true;
      continue;
    }
    let layout: RetroArchSaveLayout;
    try {
      layout = await configuredSaveLayout(
        romPath,
        platform,
        configPath,
        baseConfig
      );
    } catch {
      unresolved = true;
      continue;
    }
    const { saveDirectory, stateDirectory } = layout;
    if (!saveDirectory && !stateDirectory) {
      unresolved = true;
      continue;
    }
    if (!saveDirectory || !stateDirectory) unresolved = true;
    const transferPakRom = path.join(
      path.dirname(romPath),
      `${path.basename(romPath)}.gb`
    );
    const transferPakStat =
      platform === "n64"
        ? await fs.lstat(transferPakRom).catch(() => null)
        : null;
    locations.push({
      rawPath: retroArchGameRawPath(platform),
      romPath,
      saveDirectory,
      stateDirectory,
      stem: path.parse(romPath).name,
      hasTransferPak: Boolean(
        transferPakStat?.isFile() && !transferPakStat.isSymbolicLink()
      ),
    });
  }
  if (!locations.length && !unresolved) unresolved = true;
  const conflictingStems = await conflictingRomStems(game, {
    configPath,
    baseConfig,
  });
  if (conflictingStems.size > 0) unresolved = true;
  if (!locations.some((location) => location.romPath === activePath)) {
    throw new Error("cloud_save_retroarch_rom_missing");
  }
  const safeLocations = locations.filter(
    (location) => !conflictingStems.has(retroArchSaveStem(location.romPath))
  );
  const activeLocation = safeLocations.find(
    (location) => location.romPath === activePath
  );
  if (!activeLocation) {
    throw new Error("cloud_save_retroarch_rom_missing");
  }
  return {
    locations: safeLocations,
    activeLocation,
    unresolved,
    platform,
    configPath,
  };
};
