import axios from "axios";
import path from "node:path";
import fs from "node:fs";
import { crc32 } from "crc";
import { parseBuffer, writeBuffer } from "steam-shortcut-editor";
import type { SteamShortcut } from "@types";
import { logger } from "../logger";
import { parseSteamAppDetailsResponse, type SteamAppDetailsResponse } from "../steam-app-details";
import { getSteamLanguage, getSteamLocation } from "./steam-part-1";

export const getSteamAppDetails = async (
  objectId: string,
  language: string
) => {
  const searchParams = new URLSearchParams({
    appids: objectId,
    l: getSteamLanguage(language),
    cc: "us",
  });

  return axios
    .get<SteamAppDetailsResponse>(
      `http://store.steampowered.com/api/appdetails?${searchParams.toString()}`
    )
    .then((response) => parseSteamAppDetailsResponse(response.data, objectId))
    .catch((err) => {
      logger.error("Error on getSteamAppDetails", {
        message: err?.message,
        code: err?.code,
        name: err?.name,
      });
      return null;
    });
};

export const getSteamUsersIds = async () => {
  const steamLocation = await getSteamLocation().catch(() => null);

  if (!steamLocation) {
    return [];
  }

  const userDataPath = path.join(steamLocation, "userdata");

  if (!fs.existsSync(userDataPath)) {
    return [];
  }

  const userIds = fs.readdirSync(userDataPath, {
    withFileTypes: true,
  });

  return userIds
    .filter((dir) => dir.isDirectory())
    .map((dir) => Number(dir.name));
};

export const getSteamShortcuts = async (steamUserId: number) => {
  const shortcutsPath = path.join(
    await getSteamLocation(),
    "userdata",
    steamUserId.toString(),
    "config",
    "shortcuts.vdf"
  );

  if (!fs.existsSync(shortcutsPath)) {
    return [];
  }

  const shortcuts = parseBuffer(fs.readFileSync(shortcutsPath));

  return shortcuts.shortcuts as SteamShortcut[];
};

export const generateSteamShortcutAppId = (
  exePath: string,
  gameName: string
) => {
  const input = exePath + gameName;
  const crcValue = crc32(input) >>> 0;
  const steamAppId = (crcValue | 0x80000000) >>> 0;
  return steamAppId;
};

export interface CreateSteamShortcutOptions {
  openVr?: boolean;
}

export interface SteamShortcutLaunchConfig {
  appIdSeed?: string;
  launchOptions?: string;
}

export const composeSteamShortcut = (
  title: string,
  executablePath: string,
  iconPath: string | null,
  options?: CreateSteamShortcutOptions,
  launchConfig: SteamShortcutLaunchConfig = {}
): SteamShortcut => {
  return {
    appid: generateSteamShortcutAppId(
      executablePath,
      launchConfig.appIdSeed ?? title
    ),
    appname: title,
    Exe: `"${executablePath}"`,
    StartDir: `"${path.dirname(executablePath)}"`,
    icon: iconPath ?? "",
    ShortcutPath: "",
    LaunchOptions: launchConfig.launchOptions ?? "",
    IsHidden: false,
    AllowDesktopConfig: true,
    AllowOverlay: true,
    OpenVR: Boolean(options?.openVr),
    Devkit: false,
    DevkitGameID: "",
    DevkitOverrideAppID: false,
    LastPlayTime: 0,
    FlatpakAppID: "",
  };
};

export const writeSteamShortcuts = async (
  steamUserId: number,
  shortcuts: SteamShortcut[]
) => {
  const buffer = writeBuffer({ shortcuts });

  return fs.promises.writeFile(
    path.join(
      await getSteamLocation(),
      "userdata",
      steamUserId.toString(),
      "config",
      "shortcuts.vdf"
    ),
    buffer
  );
};
