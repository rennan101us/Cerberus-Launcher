import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { db, levelKeys } from "@main/level";
import { logger } from "../../logger";
import { duckstationConfigCandidates, findExistingConfig } from "../emulator-config";
import { buildRetroArchAchievementLogLaunchArguments, restoreRetroArchSouvenirConfigValues } from "../retroarch-souvenir-config-value";
import { getIniLine, restoreIniValue, setIniValue } from "../duckstation-souvenir-config-value";
import { retroArchConfigCandidates } from "../../retroarch/retroarch-config-paths";

export interface RetroArchSouvenirConfigBackup {
  configPath: string;
  originalLine: string | null;
  originalScreenshotDirectoryLine?: string | null;
}

export interface DuckStationSouvenirConfigBackup {
  configPath: string;
  originalLine: string | null;
}

export interface EmulatorSouvenirSession {
  kind: "retroarch" | "ppsspp" | "dolphin" | "rpcs3";
  launchArguments: string[];
  logPath: string | null;
  logOffset: number | null;
  sessionDirectory: string | null;
  cleanupFilePaths: string[];
}

export const getRetroArchSouvenirConfigBackups = async () =>
  (await db.get<string, RetroArchSouvenirConfigBackup[]>(
    levelKeys.retroArchSouvenirConfigBackups,
    { valueEncoding: "json" }
  )) ?? [];

export const findRetroArchConfig = (executablePath: string) =>
  findExistingConfig(retroArchConfigCandidates(executablePath));

export const restoreRetroArchAchievementScreenshots = async () => {
  let backups: RetroArchSouvenirConfigBackup[];

  try {
    backups = await getRetroArchSouvenirConfigBackups();
  } catch (error) {
    logger.error("Failed to read RetroArch souvenir config backups", error);
    return;
  }

  const retainedBackups: RetroArchSouvenirConfigBackup[] = [];

  for (const backup of backups) {
    if (!fs.existsSync(backup.configPath)) continue;

    try {
      const content = fs.readFileSync(backup.configPath, "utf8");
      const restored = restoreRetroArchSouvenirConfigValues(
        content,
        backup.originalLine,
        backup.originalScreenshotDirectoryLine
      );

      if (restored !== content) {
        fs.writeFileSync(backup.configPath, restored, "utf8");
      }

      logger.info("Restored RetroArch achievement screenshot configuration", {
        configPath: backup.configPath,
      });
    } catch (error) {
      retainedBackups.push(backup);
      logger.error(
        "Failed to restore RetroArch achievement screenshots",
        error
      );
    }
  }

  if (retainedBackups.length) {
    await db.put<string, RetroArchSouvenirConfigBackup[]>(
      levelKeys.retroArchSouvenirConfigBackups,
      retainedBackups,
      { valueEncoding: "json" }
    );
  } else {
    await db.del(levelKeys.retroArchSouvenirConfigBackups);
  }
};

export const createRetroArchSouvenirSession = async (
  executablePath: string
): Promise<EmulatorSouvenirSession | null> => {
  await restoreRetroArchAchievementScreenshots();

  let sessionDirectory: string | null = null;

  try {
    const sessionRoot = executablePath.includes("org.libretro.RetroArch")
      ? path.join(
          os.homedir(),
          ".var",
          "app",
          "org.libretro.RetroArch",
          "cache"
        )
      : os.tmpdir();
    await fs.promises.mkdir(sessionRoot, { recursive: true });
    sessionDirectory = await fs.promises.mkdtemp(
      path.join(sessionRoot, "hydra-retroarch-achievements-")
    );
    const logPath = path.join(sessionDirectory, "retroarch.log");

    logger.info("Prepared RetroArch achievement session", { logPath });

    return {
      kind: "retroarch",
      launchArguments: buildRetroArchAchievementLogLaunchArguments(logPath),
      logPath,
      logOffset: 0,
      sessionDirectory,
      cleanupFilePaths: [],
    };
  } catch (error) {
    if (sessionDirectory) {
      await fs.promises
        .rm(sessionDirectory, { recursive: true, force: true })
        .catch(() => {});
    }
    logger.error("Failed to prepare RetroArch achievement session", error);
    return null;
  }
};

export const cleanupEmulatorSouvenirSession = async (
  session: EmulatorSouvenirSession | null | undefined
) => {
  if (!session) return;

  for (const filePath of session.cleanupFilePaths) {
    await fs.promises.rm(filePath, { force: true }).catch((error) => {
      logger.error("Failed to clean up emulator souvenir file", {
        filePath,
        error,
      });
    });
  }

  if (session.sessionDirectory) {
    try {
      await fs.promises.rm(session.sessionDirectory, {
        recursive: true,
        force: true,
      });
      logger.info("Cleaned up emulator souvenir session", {
        kind: session.kind,
        sessionDirectory: session.sessionDirectory,
      });
    } catch (error) {
      logger.error("Failed to clean up emulator souvenir session", error);
    }
  }
};

export const getDuckStationSouvenirConfigBackups = async () =>
  (await db.get<string, DuckStationSouvenirConfigBackup[]>(
    levelKeys.duckStationSouvenirConfigBackups,
    { valueEncoding: "json" }
  )) ?? [];

export const enableDuckStationFileLogging = async () => {
  const configPath = findExistingConfig(duckstationConfigCandidates());

  if (!configPath) return;

  try {
    const content = fs.readFileSync(configPath, "utf8");
    const backups = await getDuckStationSouvenirConfigBackups();
    if (!backups.some((backup) => backup.configPath === configPath)) {
      await db.put<string, DuckStationSouvenirConfigBackup[]>(
        levelKeys.duckStationSouvenirConfigBackups,
        [
          ...backups,
          {
            configPath,
            originalLine: getIniLine(content, "Logging", "LogToFile"),
          },
        ],
        { valueEncoding: "json" }
      );
    }
    const updated = setIniValue(content, "Logging", "LogToFile", "true");

    if (updated !== content) fs.writeFileSync(configPath, updated, "utf8");
  } catch (error) {
    logger.error("Failed to enable DuckStation file logging", error);
  }
};

export const restoreDuckStationFileLogging = async () => {
  let backups: DuckStationSouvenirConfigBackup[];

  try {
    backups = await getDuckStationSouvenirConfigBackups();
  } catch (error) {
    logger.error("Failed to read DuckStation souvenir config backups", error);
    return;
  }

  const retainedBackups: DuckStationSouvenirConfigBackup[] = [];

  for (const backup of backups) {
    if (!fs.existsSync(backup.configPath)) continue;

    try {
      const content = fs.readFileSync(backup.configPath, "utf8");
      const restored = restoreIniValue(
        content,
        "Logging",
        "LogToFile",
        backup.originalLine
      );
      if (restored !== content) {
        fs.writeFileSync(backup.configPath, restored, "utf8");
      }
    } catch (error) {
      retainedBackups.push(backup);
      logger.error("Failed to restore DuckStation file logging", error);
    }
  }

  if (retainedBackups.length) {
    await db.put<string, DuckStationSouvenirConfigBackup[]>(
      levelKeys.duckStationSouvenirConfigBackups,
      retainedBackups,
      { valueEncoding: "json" }
    );
  } else {
    await db.del(levelKeys.duckStationSouvenirConfigBackups);
  }
};
