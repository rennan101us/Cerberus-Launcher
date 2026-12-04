import fs from "node:fs";
import { getChild, toLaunchEntry, getString, READ_CHUNK_SIZE, parseSteamStringTable, getLayout, parseBinaryKeyValues, SKIPPED_LAUNCH_TYPES } from "./steam-app-info-core-part-1";
import type { SteamKeyValues, SteamAppInfo, SteamLaunchEntry } from "./steam-app-info-core-part-1";

export const toSteamAppInfo = (
  appId: string,
  keyValues: SteamKeyValues
): SteamAppInfo => {
  const root = getChild(keyValues, "appinfo") ?? keyValues;
  const common = getChild(root, "common");
  const launch = getChild(getChild(root, "config"), "launch");

  const launchEntries =
    launch && typeof launch === "object"
      ? Object.keys(launch)
          .sort((a, b) => Number(a) - Number(b))
          .map((key) => toLaunchEntry(launch[key]))
          .filter((entry): entry is SteamLaunchEntry => entry !== null)
      : [];

  return {
    appId,
    type: getString(common, "type")?.toLowerCase() ?? null,
    name: getString(common, "name"),
    launch: launchEntries,
  };
};

export class SequentialFileReader {
  private window = Buffer.alloc(0);
  private windowStart = 0;

  constructor(
    private readonly handle: fs.promises.FileHandle,
    private readonly fileSize: number
  ) {}

  async read(position: number, length: number): Promise<Buffer> {
    const windowOffset = position - this.windowStart;

    if (windowOffset >= 0 && windowOffset + length <= this.window.length) {
      return this.window.subarray(windowOffset, windowOffset + length);
    }

    if (position + length > this.fileSize) {
      throw new RangeError("steam-appinfo-truncated");
    }

    const size = Math.min(
      Math.max(length, READ_CHUNK_SIZE),
      this.fileSize - position
    );
    const chunk = Buffer.alloc(size);
    const { bytesRead } = await this.handle.read(chunk, 0, size, position);

    if (bytesRead < length) throw new RangeError("steam-appinfo-truncated");

    this.window = chunk.subarray(0, bytesRead);
    this.windowStart = position;

    return this.window.subarray(0, length);
  }
}

export const readStringTable = async (
  handle: fs.promises.FileHandle,
  offset: number,
  fileSize: number
) => {
  if (offset <= 0 || offset >= fileSize) {
    throw new RangeError("steam-appinfo-invalid-string-table");
  }

  const buffer = Buffer.alloc(fileSize - offset);
  await handle.read(buffer, 0, buffer.length, offset);

  return parseSteamStringTable(buffer);
};

export const readSteamAppInfo = async (
  filePath: string,
  appIds: Iterable<string>
): Promise<Map<string, SteamAppInfo>> => {
  const wantedAppIds = new Set(
    [...appIds].filter((appId) => /^\d+$/.test(appId))
  );
  const appInfos = new Map<string, SteamAppInfo>();

  if (wantedAppIds.size === 0) return appInfos;

  const handle = await fs.promises.open(filePath, "r");

  try {
    const { size: fileSize } = await handle.stat();
    const reader = new SequentialFileReader(handle, fileSize);
    const layout = getLayout(await reader.read(0, Math.min(16, fileSize)));
    const stringTable =
      layout.stringTableOffset === null
        ? null
        : await readStringTable(handle, layout.stringTableOffset, fileSize);
    const entriesEnd = layout.stringTableOffset ?? fileSize;

    let position = layout.entriesOffset;

    while (position + 8 <= entriesEnd && appInfos.size < wantedAppIds.size) {
      const entryHeader = await reader.read(position, 8);
      const appId = entryHeader.readUInt32LE(0);
      const size = entryHeader.readUInt32LE(4);

      if (appId === 0) break;

      const entryStart = position + 8;
      const appIdText = String(appId);

      if (wantedAppIds.has(appIdText) && size > layout.fixedFieldsSize) {
        const entry = await reader.read(entryStart, size);

        try {
          appInfos.set(
            appIdText,
            toSteamAppInfo(
              appIdText,
              parseBinaryKeyValues(entry, layout.fixedFieldsSize, stringTable)
            )
          );
        } catch {
          appInfos.delete(appIdText);
        }
      }

      position = entryStart + size;
    }
  } finally {
    await handle.close();
  }

  return appInfos;
};

export const FALLBACK_LAUNCH_TYPE_PRIORITY = 10;

export const getLaunchTypePriority = (type: string | null) => {
  if (!type || type === "default") return 0;
  if (type === "none") return 1;

  const option = /^option(\d+)$/.exec(type);
  if (option) return 1 + Number(option[1]);

  return FALLBACK_LAUNCH_TYPE_PRIORITY;
};

export const NATIVE_STEAM_OPERATING_SYSTEMS: Partial<Record<NodeJS.Platform, string>> =
  {
    win32: "windows",
    darwin: "macos",
  };

export const getOperatingSystemTier = (
  oslist: string[],
  platform: NodeJS.Platform
): number | null => {
  const nativeOperatingSystem =
    NATIVE_STEAM_OPERATING_SYSTEMS[platform] ?? "linux";

  if (oslist.includes(nativeOperatingSystem)) return 0;
  if (oslist.length === 0) return 1;
  if (platform === "linux" && oslist.includes("windows")) return 1;

  return null;
};

export const selectSteamLaunchCandidates = (
  appInfo: SteamAppInfo,
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch
): SteamLaunchEntry[] => {
  const is64Bit = arch === "x64" || arch === "arm64";

  return appInfo.launch
    .map((entry, index) => ({
      entry,
      index,
      tier: getOperatingSystemTier(entry.oslist, platform),
    }))
    .filter(
      (
        candidate
      ): candidate is {
        entry: SteamLaunchEntry;
        index: number;
        tier: number;
      } =>
        candidate.tier !== null &&
        !SKIPPED_LAUNCH_TYPES.has(candidate.entry.type ?? "") &&
        !/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate.entry.executable) &&
        !(candidate.entry.osarch === "64" && !is64Bit)
    )
    .sort(
      (a, b) =>
        Number(a.entry.betakey !== null) - Number(b.entry.betakey !== null) ||
        a.tier - b.tier ||
        getLaunchTypePriority(a.entry.type) -
          getLaunchTypePriority(b.entry.type) ||
        Number(is64Bit && a.entry.osarch === "32") -
          Number(is64Bit && b.entry.osarch === "32") ||
        a.index - b.index
    )
    .map(({ entry }) => entry);
};

export const toSteamExecutableSegments = (executable: string): string[] =>
  executable
    .trim()
    .replace(/^"(.*)"$/, "$1")
    .split(/[\\/]+/)
    .filter((segment) => segment !== "" && segment !== ".");

export interface SteamLaunchExecutable {
  appId: string;
  executablePath: string;
  appType: string | null;
}

export const isFile = (filePath: string) =>
  fs.promises
    .stat(filePath)
    .then((stats) => stats.isFile())
    .catch(() => false);

export const findEntryIgnoringCase = async (directory: string, name: string) => {
  const entries = await fs.promises.readdir(directory).catch(() => []);
  const lowerName = name.toLowerCase();

  return entries.find((entry) => entry.toLowerCase() === lowerName) ?? null;
};
