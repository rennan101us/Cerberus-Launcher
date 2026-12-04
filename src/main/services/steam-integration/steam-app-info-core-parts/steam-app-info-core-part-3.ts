import path from "node:path";
import { isFile, findEntryIgnoringCase, selectSteamLaunchCandidates, toSteamExecutableSegments } from "./steam-app-info-core-part-2";
import type { SteamAppInfo } from "./steam-app-info-core-part-1";
import type { SteamLaunchExecutable } from "./steam-app-info-core-part-2";

export const resolvePathIgnoringCase = async (
  root: string,
  segments: string[],
  platform: NodeJS.Platform = process.platform
): Promise<string | null> => {
  const exactPath = path.join(root, ...segments);

  if (await isFile(exactPath)) return exactPath;
  if (platform === "win32") return null;

  let current = root;

  for (const segment of segments) {
    if (segment === "..") return null;

    const match = await findEntryIgnoringCase(current, segment);
    if (!match) return null;

    current = path.join(current, match);
  }

  return (await isFile(current)) ? current : null;
};

export const resolveSteamAppExecutable = async (
  appInfo: SteamAppInfo,
  installDirectory: string,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): Promise<string | null> => {
  for (const candidate of selectSteamLaunchCandidates(
    appInfo,
    platform,
    arch
  )) {
    const segments = toSteamExecutableSegments(candidate.executable);
    if (segments.length === 0 || segments.includes("..")) continue;

    const executablePath = await resolvePathIgnoringCase(
      installDirectory,
      segments,
      platform
    );

    if (executablePath) return executablePath;
  }

  return null;
};

export const resolveSteamLaunchExecutables = async (
  appInfos: Map<string, SteamAppInfo>,
  installDirectories: Map<string, string>,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): Promise<Map<string, SteamLaunchExecutable>> => {
  const executables = new Map<string, SteamLaunchExecutable>();

  for (const [appId, installDirectory] of installDirectories) {
    const appInfo = appInfos.get(appId);
    if (!appInfo) continue;

    const executablePath = await resolveSteamAppExecutable(
      appInfo,
      installDirectory,
      platform,
      arch
    );

    if (executablePath) {
      executables.set(appId, {
        appId,
        executablePath,
        appType: appInfo.type,
      });
    }
  }

  return executables;
};
