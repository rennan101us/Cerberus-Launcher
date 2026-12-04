import { homedir } from "node:os";
import path from "node:path";
import type { CloudSaveCustomPathPlatform, CloudSavePathContext, GameShop } from "@types";
import { getWinePrefixUserProfile } from "../../wine-prefix.js";

export const CLOUD_SAVE_CUSTOM_PATH_PREFIX = "<custom>";

export const CLOUD_SAVE_CUSTOM_ABSOLUTE_PATH_MARKER = "<absolute>";

export const PLATFORM_MARKERS: Record<CloudSaveCustomPathPlatform, string> = {
  windows: "<windows>",
  linux: "<linux>",
  mac: "<mac>",
};

export type PortablePathToken =
  | "<home>"
  | "<base>"
  | "<root>"
  | "<storeUserId>"
  | "<winAppData>"
  | "<winLocalAppData>"
  | "<winDocuments>"
  | "<xdgData>"
  | "<xdgConfig>";

export interface CloudSaveCustomPathContext {
  platform: CloudSaveCustomPathPlatform;
  homeDir: string;
  documentsDir?: string;
  appDataDir?: string;
  localAppDataDir?: string;
  xdgDataDir?: string;
  xdgConfigDir?: string;
  windowsCompatibility?: boolean;
  winePrefixPath?: string;
  wineUserProfilePath?: string;
  installDir?: string;
  storeRoot?: string;
  storeUserIds?: string[];
  preferredStoreUserId?: string;
}

export const trimTrailingForwardSeparators = (value: string) => {
  let end = value.length;
  while (end > 0 && value[end - 1] === "/") end -= 1;
  return value.slice(0, end);
};

export const installDirectory = (executablePath?: string) => {
  if (!executablePath) return undefined;
  const normalized = trimTrailingForwardSeparators(
    executablePath.replaceAll("\\", "/")
  );
  const marker = "/steamapps/common/";
  const markerIndex = normalized.toLocaleLowerCase("en-US").indexOf(marker);
  if (markerIndex >= 0) {
    const gameStart = markerIndex + marker.length;
    const nextSeparator = normalized.indexOf("/", gameStart);
    return normalized.slice(
      0,
      nextSeparator < 0 ? normalized.length : nextSeparator
    );
  }
  const separator = normalized.lastIndexOf("/");
  return separator > 0 ? normalized.slice(0, separator) : undefined;
};

export const derivedStoreRoot = (executablePath?: string) => {
  if (!executablePath) return undefined;
  const normalized = executablePath.replaceAll("\\", "/");
  const marker = "/steamapps/common/";
  const markerIndex = normalized.toLocaleLowerCase("en-US").indexOf(marker);
  return markerIndex >= 0 ? normalized.slice(0, markerIndex) : undefined;
};

export const storeUserIdsFromContext = (
  context: Pick<CloudSavePathContext, "storeUserContext">
) => {
  const ids: string[] = [];
  const accounts = [
    ...(context.storeUserContext.active
      ? [context.storeUserContext.active]
      : []),
    ...context.storeUserContext.known,
  ];
  for (const account of accounts) {
    for (const id of [account.steamId64, account.accountId32]) {
      if (id && !ids.includes(id)) ids.push(id);
    }
  }
  return ids;
};

export const currentPlatform = (): CloudSaveCustomPathPlatform => {
  if (process.platform === "win32") return "windows";
  if (process.platform === "darwin") return "mac";
  return "linux";
};

export const getCurrentCloudSaveCustomPathPlatform = currentPlatform;

export const getCurrentCloudSaveCustomPathContext =
  (): CloudSaveCustomPathContext => {
    const platform = currentPlatform();
    const homeDir =
      platform === "windows" ? process.env.USERPROFILE || homedir() : homedir();

    if (platform === "windows") {
      const appDataDir =
        process.env.APPDATA || path.win32.join(homeDir, "AppData", "Roaming");
      return {
        platform,
        homeDir,
        documentsDir: path.win32.join(homeDir, "Documents"),
        appDataDir,
        localAppDataDir:
          process.env.LOCALAPPDATA ||
          path.win32.join(path.win32.dirname(appDataDir), "Local"),
      };
    }

    if (platform === "mac") {
      const appDataDir = path.posix.join(
        homeDir,
        "Library",
        "Application Support"
      );
      return {
        platform,
        homeDir,
        appDataDir,
        xdgDataDir: appDataDir,
        xdgConfigDir: path.posix.join(homeDir, "Library", "Preferences"),
      };
    }

    return {
      platform,
      homeDir,
      appDataDir:
        process.env.XDG_CONFIG_HOME || path.posix.join(homeDir, ".config"),
      xdgDataDir:
        process.env.XDG_DATA_HOME ||
        path.posix.join(homeDir, ".local", "share"),
      xdgConfigDir:
        process.env.XDG_CONFIG_HOME || path.posix.join(homeDir, ".config"),
    };
  };

export const cloudSaveCustomPathContextFromPathContext = (
  context: Pick<
    CloudSavePathContext,
    | "platform"
    | "homeDir"
    | "documentsDir"
    | "appDataDir"
    | "executablePath"
    | "winePrefixPath"
    | "steamPath"
    | "objectId"
    | "storeUserContext"
  >
): CloudSaveCustomPathContext => {
  const windowsCompatibility =
    context.platform === "linux" &&
    context.executablePath?.toLowerCase().endsWith(".exe") === true;
  const winePrefixPath = windowsCompatibility
    ? context.winePrefixPath
    : undefined;
  const wineUserProfilePath = winePrefixPath
    ? getWinePrefixUserProfile(winePrefixPath)?.path
    : undefined;
  const common = {
    installDir: installDirectory(context.executablePath),
    storeRoot: derivedStoreRoot(context.executablePath) ?? context.steamPath,
    storeUserIds: storeUserIdsFromContext(context),
  };

  if (context.platform === "windows") {
    return {
      ...context,
      ...common,
      localAppDataDir:
        process.env.LOCALAPPDATA ||
        (context.appDataDir
          ? path.win32.join(path.win32.dirname(context.appDataDir), "Local")
          : path.win32.join(context.homeDir, "AppData", "Local")),
    };
  }
  if (context.platform === "mac") {
    return {
      ...context,
      ...common,
      xdgDataDir:
        context.appDataDir ||
        path.posix.join(context.homeDir, "Library", "Application Support"),
      xdgConfigDir: path.posix.join(context.homeDir, "Library", "Preferences"),
    };
  }
  return {
    ...context,
    ...common,
    xdgDataDir: path.posix.join(context.homeDir, ".local", "share"),
    xdgConfigDir:
      context.appDataDir || path.posix.join(context.homeDir, ".config"),
    windowsCompatibility,
    winePrefixPath,
    wineUserProfilePath,
  };
};

export const cloudSaveCustomPathStorageKey = (
  userId: string,
  shop: GameShop,
  objectId: string
) => JSON.stringify([userId, shop, objectId]);

export const trimTrailingSeparators = (
  value: string,
  platform: CloudSaveCustomPathPlatform
) => {
  if (platform === "windows" && /^[A-Z]:\/$/i.test(value)) return value;
  if (platform !== "windows" && value === "/") return value;
  return trimTrailingForwardSeparators(value);
};

export const normalizeAbsolutePath = (
  value: string,
  platform: CloudSaveCustomPathPlatform
) => {
  let normalized = value.normalize("NFC").replaceAll("\\", "/");
  normalized = trimTrailingSeparators(normalized, platform);
  if (platform === "windows") {
    normalized = normalized.replace(/^[a-z]:/, (drive) => drive.toUpperCase());
  }
  return normalized;
};
