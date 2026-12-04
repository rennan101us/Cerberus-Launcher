import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { logger } from "../../logger";
import { findExistingConfig } from "../emulator-config";
import { dolphinLogPath } from "../emulator-log-paths";
import { buildPPSSPPSouvenirLaunchArguments, enablePPSSPPAchievementLog } from "../ppsspp-souvenir-config-value";
import { ppssppConfigCandidates } from "../ppsspp-paths";
import type { EmulatorSouvenirSession } from "./emulator-souvenir-config-part-1";

export const createPPSSPPSouvenirSession = async (
  executablePath: string
): Promise<EmulatorSouvenirSession | null> => {
  const configPath = findExistingConfig(ppssppConfigCandidates(executablePath));
  if (!configPath) {
    logger.warn("Could not prepare PPSSPP souvenirs without ppsspp.ini", {
      executablePath,
    });
    return null;
  }

  let sessionConfigPath: string | null = null;
  let sessionDirectory: string | null = null;

  try {
    const sessionRoot = executablePath.includes("org.ppsspp.PPSSPP")
      ? path.join(os.homedir(), ".var", "app", "org.ppsspp.PPSSPP", "cache")
      : os.tmpdir();
    await fs.promises.mkdir(sessionRoot, { recursive: true });
    sessionDirectory = await fs.promises.mkdtemp(
      path.join(sessionRoot, "hydra-ppsspp-souvenirs-")
    );
    const logPath = path.join(sessionDirectory, "ppsspp.log");
    const sessionConfigName = `hydra-souvenirs-${randomUUID()}.ini`;
    sessionConfigPath = path.join(path.dirname(configPath), sessionConfigName);
    const config = await fs.promises.readFile(configPath, "utf8");
    await fs.promises.writeFile(
      sessionConfigPath,
      enablePPSSPPAchievementLog(config),
      "utf8"
    );

    return {
      kind: "ppsspp",
      launchArguments: buildPPSSPPSouvenirLaunchArguments(
        sessionConfigName,
        logPath
      ),
      logPath,
      logOffset: 0,
      sessionDirectory,
      cleanupFilePaths: [sessionConfigPath],
    };
  } catch (error) {
    if (sessionConfigPath) {
      await fs.promises.rm(sessionConfigPath, { force: true }).catch(() => {});
    }
    if (sessionDirectory) {
      await fs.promises
        .rm(sessionDirectory, { recursive: true, force: true })
        .catch(() => {});
    }
    logger.error("Failed to prepare PPSSPP souvenir session", error);
    return null;
  }
};

export const createDolphinSouvenirSession = (
  executablePath: string
): EmulatorSouvenirSession | null => {
  const logPath = dolphinLogPath(executablePath);
  if (!logPath) return null;

  return {
    kind: "dolphin",
    launchArguments: [
      "--config=Logger.Options.WriteToFile=True",
      "--config=Logger.Options.Verbosity=4",
      "--config=Logger.Logs.RetroAchievements=True",
    ],
    logPath,
    logOffset: fs.existsSync(logPath) ? fs.statSync(logPath).size : 0,
    sessionDirectory: null,
    cleanupFilePaths: [],
  };
};
