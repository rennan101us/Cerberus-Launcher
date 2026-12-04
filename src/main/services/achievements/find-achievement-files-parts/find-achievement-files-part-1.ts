import path from "node:path";
import { Cracker } from "@shared";
import { SystemPath } from "../../system-path";

export const getWineUserName = () => {
  if (process.platform === "darwin") {
    return "crossover";
  }
  return SystemPath.getPath("home").split("/").pop() || "steamuser";
};

export const getAppDataPath = () => {
  if (process.platform === "win32") {
    return SystemPath.getPath("appData");
  }

  return path.join("drive_c", "users", getWineUserName(), "AppData", "Roaming");
};

export const getDocumentsPath = () => {
  if (process.platform === "win32") {
    return SystemPath.getPath("documents");
  }

  return path.join("drive_c", "users", getWineUserName(), "Documents");
};

export const getPublicDocumentsPath = () => {
  if (process.platform === "win32") {
    return path.join("C:", "Users", "Public", "Documents");
  }

  return path.join("drive_c", "users", "Public", "Documents");
};

export const getLocalAppDataPath = () => {
  if (process.platform === "win32") {
    return path.join(appData, "..", "Local");
  }

  return path.join("drive_c", "users", getWineUserName(), "AppData", "Local");
};

export const getProgramDataPath = () => {
  if (process.platform === "win32") {
    return path.join("C:", "ProgramData");
  }

  return path.join("drive_c", "ProgramData");
};

export const GAME_DIRECTORY_ONLY_CRACKERS = new Set([
  Cracker.userstats,
  Cracker._3dm,
  Cracker.ali213,
]);

export const publicDocuments = getPublicDocumentsPath();

export const programData = getProgramDataPath();

export const appData = getAppDataPath();

export const documents = getDocumentsPath();

export const localAppData = getLocalAppDataPath();

export const crackers = [
  Cracker.codex,
  Cracker.goldberg,
  Cracker.rune,
  Cracker.onlineFix,
  Cracker.userstats,
  Cracker.rld,
  Cracker.creamAPI,
  Cracker.skidrow,
  Cracker.smartSteamEmu,
  Cracker.empress,
  Cracker.flt,
  Cracker.razor1911,
];
