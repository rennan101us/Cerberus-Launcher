import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Game, UserLocationCoverage } from "@types";
import { getCloudSaveRetroArchPlatform, getSelectedRetroArchRomPath, getRetroArchRomExtensions } from "@shared";
import { getRetroArchConfig } from "../../retroarch/retroarch-repository";
import { PLATFORM_TO_CORE, RETROARCH_CORES } from "../../retroarch/retroarch-cores";
import { findRetroArchConfig } from "../../emulators/emulator-souvenir-config";
import { parseRetroArchSaveConfig, resolveRetroArchConfiguredPath, resolveRetroArchOverrideDirectory, resolveRetroArchSaveDirectory, shouldLoadRetroArchOverrides, type RetroArchSaveConfig } from "../retroarch-save-config";
import { type RetroArchSaveLayout } from "../retroarch-save-collision";

export const RETROARCH_STATE_SLOT_SEARCH_LIMIT = 100_000;

export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export const coverage = (
  rawPath: string,
  variantId: string,
  complete: boolean
): UserLocationCoverage => ({
  candidateId: hash(rawPath),
  ruleId: hash(JSON.stringify(["emulator", rawPath])),
  variantId,
  rawPath,
  selectedRoot: true,
  authority: "exact",
  outcome: complete ? "scanned" : "partial",
  enumeratedCompletely: complete,
  warningCodes: complete ? [] : ["retroarch-location-partial"],
});

export const unresolvedCoverage = (reason: string): UserLocationCoverage => ({
  candidateId: hash(reason),
  ruleId: hash("emulator:retroarch"),
  rawPath: "<emulator>/retroarch/unresolved",
  selectedRoot: false,
  authority: "inferred",
  outcome: "unresolved",
  enumeratedCompletely: false,
  warningCodes: [reason],
});

export const readConfig = async (configPath: string) =>
  parseRetroArchSaveConfig(await fs.readFile(configPath, "utf8"));

export const retroArchStateMetadataForGame = async (game: Game) => {
  const platform = getCloudSaveRetroArchPlatform(game.shop, game.platform);
  if (!platform) return null;
  return {
    emulatorId: "retroarch",
    coreId: PLATFORM_TO_CORE[platform],
  };
};

export const getRetroArchInstalledCoreVersion = async (
  game: Game
): Promise<string | null> => {
  const platform = getCloudSaveRetroArchPlatform(game.shop, game.platform);
  if (!platform) return null;
  const core = PLATFORM_TO_CORE[platform];
  const emulator = await getRetroArchConfig().catch(() => null);
  const corePath = emulator?.cores[core]?.path;
  if (!corePath) return null;
  const configPath = emulator?.executablePath
    ? findRetroArchConfig(emulator.executablePath)
    : null;
  const values = configPath
    ? await readConfig(configPath).catch(() => null)
    : null;
  const configuredInfoDir =
    values?.libretro_info_path &&
    values.libretro_info_path !== "default" &&
    configPath
      ? resolveRetroArchConfiguredPath(
          values.libretro_info_path,
          configPath,
          os.homedir()
        )
      : null;
  const infoName = `${path.parse(corePath).name}.info`;
  const infoDirectories = [
    configuredInfoDir,
    path.resolve(path.dirname(corePath), "..", "info"),
  ].filter((directory): directory is string => Boolean(directory));
  for (const directory of infoDirectories) {
    const content = await fs
      .readFile(path.join(directory, infoName), "utf8")
      .catch(() => null);
    if (!content) continue;
    const version = parseRetroArchSaveConfig(content).display_version;
    if (version) return version;
  }
  return null;
};

export const mergeOverrides = async (
  configPath: string,
  values: RetroArchSaveConfig,
  romPath: string,
  coreName: string
) => {
  if (!shouldLoadRetroArchOverrides(values)) return values;
  const configDirectory = resolveRetroArchOverrideDirectory(
    values,
    configPath,
    os.homedir()
  );
  const coreDirectory = path.join(configDirectory, coreName);
  const candidates = [
    path.join(coreDirectory, `${coreName}.cfg`),
    path.join(coreDirectory, `${path.basename(path.dirname(romPath))}.cfg`),
    path.join(coreDirectory, `${path.parse(romPath).name}.cfg`),
  ];
  let effective = { ...values };
  for (const candidate of candidates) {
    const content = await fs
      .readFile(candidate, "utf8")
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
    if (content !== null) {
      effective = { ...effective, ...parseRetroArchSaveConfig(content) };
    }
  }
  return effective;
};

export const configuredSaveLayout = async (
  romPath: string,
  platform: NonNullable<ReturnType<typeof getCloudSaveRetroArchPlatform>>,
  configPath: string,
  baseConfig: RetroArchSaveConfig
): Promise<RetroArchSaveLayout> => {
  const coreName = RETROARCH_CORES[PLATFORM_TO_CORE[platform]].displayName;
  const values = await mergeOverrides(
    configPath,
    baseConfig,
    romPath,
    coreName
  );
  return {
    romPath,
    saveDirectory: resolveRetroArchSaveDirectory({
      values,
      configPath,
      homeDir: os.homedir(),
      romPath,
      coreName,
    }),
    stateDirectory: resolveRetroArchSaveDirectory({
      values,
      configPath,
      homeDir: os.homedir(),
      romPath,
      coreName,
      kind: "state",
    }),
  };
};

export const getRetroArchSaveEnvironmentKey = async (game: Game) => {
  const platform = getCloudSaveRetroArchPlatform(game.shop, game.platform);
  if (!platform) return "retroarch-platform-unresolved";
  const emulator = await getRetroArchConfig().catch(() => null);
  const configPath = emulator?.executablePath
    ? findRetroArchConfig(emulator.executablePath)
    : null;
  if (!configPath) return "retroarch-config-unresolved";
  const core = PLATFORM_TO_CORE[platform];
  try {
    const configContents = await fs.readFile(configPath, "utf8");
    parseRetroArchSaveConfig(configContents);
    return JSON.stringify([
      "retroarch-v2",
      platform,
      core,
      path.resolve(configPath),
      hash(configContents),
    ]);
  } catch {
    return "retroarch-save-config-unresolved";
  }
};

export const getSelectedRetroArchRom = async (game: Game) => {
  const platform = getCloudSaveRetroArchPlatform(game.shop, game.platform);
  if (!platform) return null;
  const selectedPath = getSelectedRetroArchRomPath(game);
  if (!selectedPath) return null;
  if (
    !getRetroArchRomExtensions(platform).includes(
      path.extname(selectedPath).slice(1).toLowerCase()
    )
  )
    return null;
  const stat = await fs.lstat(selectedPath).catch(() => null);
  return stat?.isFile() && !stat.isSymbolicLink() ? selectedPath : null;
};
