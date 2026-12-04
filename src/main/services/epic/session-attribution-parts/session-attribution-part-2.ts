import { EPIC_SESSION_MAX_FILE_BYTES } from "../legendary-auth.js";
import fs from "node:fs/promises";
import path from "node:path";
import { isRecord } from "../auth-protocol.js";
import { parseEpicInstallManifest } from "./session-attribution-part-1";
import type { EpicInstallManifest } from "./session-attribution-part-1";

export async function readEpicStoreManifests(root: string, signal?: AbortSignal) {
  const manifests: EpicInstallManifest[] = [];
  let names: string[];
  try {
    names = await fs.readdir(root);
  } catch {
    return manifests;
  }
  for (const name of names.filter((name) => name.endsWith(".item"))) {
    if (signal?.aborted) break;
    try {
      const file = path.join(root, name);
      const stat = await fs.lstat(file);
      if (
        !stat.isFile() ||
        stat.isSymbolicLink() ||
        stat.size > EPIC_SESSION_MAX_FILE_BYTES
      )
        continue;
      const manifest = parseEpicInstallManifest(
        JSON.parse(await fs.readFile(file, "utf8"))
      );
      if (manifest) manifests.push(manifest);
    } catch {
      /* Unreadable records are not installations. */
    }
  }
  return manifests;
}

export const EPIC_INSTALLATION_LIST_MAX_BYTES = 16 * 1024 * 1024;

export const optionalString = (key: string, value: unknown) =>
  typeof value === "string" && value ? { [key]: value } : {};

export const parseLauncherLogLine = (line: string) => {
  if (!line.trim()) return null;
  try {
    const record: unknown = JSON.parse(line);
    return isRecord(record) && typeof record.installationId === "string"
      ? (record as Record<string, unknown> & { installationId: string })
      : null;
  } catch {
    return null;
  }
};

export const readLauncherLogRecords = (content: string) => {
  const latest = new Map<string, Record<string, unknown>>();
  const artifactIds = new Map<string, string>();
  for (const line of content.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const record = parseLauncherLogLine(line);
    if (!record) continue;
    latest.set(record.installationId, record);
    if (typeof record.artifactId === "string" && record.artifactId)
      artifactIds.set(record.installationId, record.artifactId);
  }
  return { latest, artifactIds };
};

export const isActiveLauncherRecord = (
  record: Record<string, unknown>
): record is Record<string, unknown> & { dir: string } =>
  record.deleted !== true &&
  record.complete === true &&
  typeof record.dir === "string" &&
  Boolean(record.dir) &&
  (typeof record.platform !== "string" || record.platform === "Windows");

export function parseEpicLauncherInstallations(content: string) {
  const { latest, artifactIds } = readLauncherLogRecords(content);
  const installations: EpicInstallManifest[] = [];
  const removedArtifactIds = new Set<string>();
  for (const [installationId, record] of latest) {
    const artifactId = artifactIds.get(installationId);
    if (!artifactId) continue;
    if (!isActiveLauncherRecord(record)) {
      removedArtifactIds.add(artifactId);
      continue;
    }
    installations.push({
      artifactId,
      installLocation: record.dir,
      ...optionalString("namespace", record.namespace),
      ...optionalString("itemId", record.itemId),
    });
  }
  return { installations, removedArtifactIds };
}

export function parseLauncherInstalledList(content: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content.replace(/^\uFEFF/, ""));
  } catch {
    return [];
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.InstallationList)) return [];
  return parsed.InstallationList.flatMap((entry): EpicInstallManifest[] => {
    if (
      !isRecord(entry) ||
      typeof entry.AppName !== "string" ||
      !entry.AppName ||
      typeof entry.InstallLocation !== "string" ||
      !entry.InstallLocation
    )
      return [];
    return [
      {
        artifactId: entry.AppName,
        installLocation: entry.InstallLocation,
        ...optionalString("namespace", entry.NamespaceId),
        ...optionalString("itemId", entry.ItemId),
      },
    ];
  });
}

export async function readInstallationList(file: string) {
  try {
    const stat = await fs.lstat(file);
    if (
      !stat.isFile() ||
      stat.isSymbolicLink() ||
      stat.size > EPIC_INSTALLATION_LIST_MAX_BYTES
    )
      return null;
    return await fs.readFile(file, "utf8");
  } catch {
    return null;
  }
}

export const isDirectory = (directory: string) =>
  fs
    .stat(directory)
    .then((stat) => stat.isDirectory())
    .catch(() => false);

export const readLegacyStoreManifests = (
  programDataRoot: string,
  signal?: AbortSignal
) =>
  readEpicStoreManifests(
    path.join(
      programDataRoot,
      "Epic",
      "EpicGamesLauncher",
      "Data",
      "Manifests"
    ),
    signal
  );

export const readLauncherV2Installations = async (localAppData: string) => {
  const content = await readInstallationList(
    path.join(localAppData, "com.epicgames.eglv2", "installations.jsonl")
  );
  return content === null
    ? { installations: [], removedArtifactIds: new Set<string>() }
    : parseEpicLauncherInstallations(content);
};

export const readLauncherInstalledFallback = async (
  programDataRoot: string,
  skippedArtifactIds: Set<string>
) => {
  const content = await readInstallationList(
    path.join(
      programDataRoot,
      "Epic",
      "UnrealEngineLauncher",
      "LauncherInstalled.dat"
    )
  );
  const candidates = (
    content ? parseLauncherInstalledList(content) : []
  ).filter((manifest) => !skippedArtifactIds.has(manifest.artifactId));
  const exists = await Promise.all(
    candidates.map((manifest) => isDirectory(manifest.installLocation))
  );
  return candidates.filter((_, index) => exists[index]);
};

export async function listEpicStoreInstallations(
  signal?: AbortSignal,
  programData = process.env.PROGRAMDATA,
  platform: NodeJS.Platform = process.platform,
  localAppData = process.env.LOCALAPPDATA
) {
  if (platform !== "win32") return [];
  const programDataRoot =
    programData && path.isAbsolute(programData) ? programData : null;
  const installations = new Map<string, EpicInstallManifest>();
  const add = (manifest: EpicInstallManifest) => {
    if (!installations.has(manifest.artifactId))
      installations.set(manifest.artifactId, manifest);
  };

  if (programDataRoot)
    (await readLegacyStoreManifests(programDataRoot, signal)).forEach(add);

  const launcherV2 =
    localAppData && path.isAbsolute(localAppData)
      ? await readLauncherV2Installations(localAppData)
      : null;
  launcherV2?.installations.forEach(add);

  if (programDataRoot && !signal?.aborted) {
    const skipped = new Set([
      ...installations.keys(),
      ...(launcherV2?.removedArtifactIds ?? []),
    ]);
    (await readLauncherInstalledFallback(programDataRoot, skipped)).forEach(
      add
    );
  }

  return [...installations.values()];
}
