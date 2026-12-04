import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Game } from "../../../../types/level.types";
import type { EpicGameInstallOption, EpicInstallPlatform, EpicLocalOwner } from "../../../../types/epic-managed.types";
import type { EpicSnapshotDlc } from "../../../../types/epic-integration.types";
import type { EpicSyncContext } from "../sync-orchestrator";
import { isRecord } from "../auth-protocol.js";
import { isEpicObjectId } from "../library-normalizer.js";
import { EPIC_SYNC_MAX_OUTPUT_BYTES } from "../constants.js";
import { EpicManagedError, type EpicManagedTarget, type LegendaryManagedRuntime } from "../legendary-managed-runtime.js";

export interface EpicOwnedGame extends EpicSyncContext {
  game: Game;
  owner: EpicLocalOwner;
  artifactIds: string[];
  dlcs: EpicSnapshotDlc[];
}

export interface EpicSelectivePack {
  id: string;
  name: string;
  tags: string[];
  downloadSizeInBytes: number;
  diskSizeInBytes: number;
}

export type EpicDlcScope =
  | { needed: ReadonlySet<string>; required: ReadonlySet<string> }
  | { deadline: number };

export interface EpicSelectiveInstall {
  requiredTags: string[];
  downloadSizeInBytes: number;
  diskSizeInBytes: number;
  packs: EpicSelectivePack[];
}

export interface EpicPreparedDlc {
  target: EpicManagedTarget;
  objectId: string;
  artifactId: string;
  name: string;
  version: string;
  downloadSizeInBytes: number;
  diskSizeInBytes: number;
  metadata: Record<string, unknown>;
  manifest?: unknown;
}

export interface EpicPreparedInstallation {
  target: EpicManagedTarget;
  downloadSizeInBytes: number;
  diskSizeInBytes: number;
  supportsCloudSaves: boolean;
  version: string;
  metadata: Record<string, unknown>;
  manifest?: unknown;
  preparationId: string;
  selective?: EpicSelectiveInstall;
  dlcs?: EpicPreparedDlc[];
}

export interface EpicPreparationReceipt {
  owned: EpicOwnedGame;
  prepared: EpicPreparedInstallation;
  expiresAt: number;
}

export interface EpicInstalledGame {
  app_name: string;
  install_path: string;
  executable: string;
  platform: EpicInstallPlatform;
  install_size: number;
  version: string;
  save_path?: string | null;
  can_run_offline?: boolean;
  requires_ot?: boolean;
  prereq_info?: Record<string, unknown> | null;
  installPath: string;
  executablePath: string;
  metadata: Record<string, unknown>;
  raw: Record<string, unknown>;
}

export interface InstallationOptions {
  runtime: LegendaryManagedRuntime;
  capture: () => Promise<EpicSyncContext>;
  captureLocal?: () => EpicSyncContext | null;
  current: (context: EpicSyncContext) => boolean;
  ownGame: (
    context: EpicSyncContext,
    objectId: string,
    signal: AbortSignal
  ) => Promise<{
    epicImport: {
      connectionId: string;
      artifactIds: string[];
      dlcs?: EpicSnapshotDlc[];
    } | null;
  } | null>;
  getGame: (objectId: string) => Promise<Game | undefined>;
  updateGame: (
    objectId: string,
    patch: (game: Game) => Partial<Game>
  ) => Promise<Game | undefined>;
  platform?: NodeJS.Platform;
  architecture?: string;
}

export interface SharedEpicRequest<T> {
  context: EpicSyncContext;
  controller: AbortController;
  expiresAt: number;
  waiters: number;
  settled: boolean;
  value?: T;
  promise: Promise<T>;
}

export const abortError = (signal: AbortSignal) =>
  signal.reason instanceof EpicManagedError
    ? signal.reason
    : new EpicManagedError("operation-cancelled");

export function waitWithSignal<T>(
  promise: Promise<T>,
  signal: AbortSignal
): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(abortError(signal));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      }
    );
  });
}

export function assertLegendarySucceeded(result: { stdout: string; stderr: string }) {
  if (
    /\b(?:ERROR|FATAL|CRITICAL):/i.test(`${result.stdout}
${result.stderr}`)
  )
    throw new EpicManagedError("process-failed");
}

export const isSafeEpicArtifact = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,254}$/.test(value) &&
  value !== "." &&
  value !== "..";

export const epicManagedTarget = (
  owned: EpicOwnedGame,
  artifactId: string,
  platform: EpicInstallPlatform
): EpicManagedTarget => ({
  auth: owned.auth,
  connection: owned.connection,
  owner: owned.owner,
  artifactId,
  platform,
});

export function isPathContained(root: string, file: string, allowRoot = false) {
  const relative = path.relative(root, file);
  return (
    (allowRoot || relative !== "") &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

export async function readManagedJson(file: string): Promise<unknown> {
  const stat = await fs.lstat(file);
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.size > EPIC_SYNC_MAX_OUTPUT_BYTES
  )
    throw new EpicManagedError("invalid-response");
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    throw new EpicManagedError("invalid-response");
  }
}

export async function writeManagedJson(file: string, value: unknown) {
  const directory = path.dirname(file);
  const stat = await fs.lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink())
    throw new EpicManagedError("invalid-path");
  const temporary = path.join(directory, `.hydra-${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, JSON.stringify(value), {
      mode: 0o600,
      flag: "wx",
    });
    await fs.rename(temporary, file);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

export function validateEpicMetadata(
  value: unknown,
  target: EpicManagedTarget,
  objectId?: string
): Record<string, unknown> {
  if (
    !isRecord(value) ||
    value.app_name !== target.artifactId ||
    !isRecord(value.metadata)
  )
    throw new EpicManagedError("invalid-artifact");
  const metadata = value.metadata;
  if (
    typeof metadata.namespace !== "string" ||
    typeof metadata.id !== "string" ||
    !isEpicObjectId(`${metadata.namespace}:${metadata.id}`) ||
    (objectId && `${metadata.namespace}:${metadata.id}` !== objectId)
  )
    throw new EpicManagedError("invalid-artifact");
  if (
    metadata.namespace === "ue" ||
    metadata.mainGameItem != null ||
    !Array.isArray(metadata.categories) ||
    !metadata.categories.some(
      (category) => isRecord(category) && category.path === "games"
    ) ||
    metadata.categories.some(
      (category) =>
        isRecord(category) &&
        ["addons", "addons/launchable"].includes(String(category.path))
    )
  )
    throw new EpicManagedError("not-installable");
  const attributes = metadata.customAttributes;
  if (
    isRecord(attributes) &&
    [
      "ThirdPartyManagedApp",
      "ThirdPartyManagedProvider",
      "partnerLinkType",
    ].some((name) => {
      const attribute = attributes[name];
      return (
        isRecord(attribute) &&
        typeof attribute.value === "string" &&
        attribute.value.trim().length > 0
      );
    })
  )
    throw new EpicManagedError("external-launcher-required");
  if (!isRecord(value.asset_infos))
    throw new EpicManagedError("invalid-artifact");
  const asset = value.asset_infos[target.platform];
  if (
    !isRecord(asset) ||
    asset.app_name !== target.artifactId ||
    asset.namespace !== metadata.namespace ||
    asset.catalog_item_id !== metadata.id
  )
    throw new EpicManagedError("invalid-artifact");
  return value;
}

export function parseEpicInstallInfo(
  value: unknown,
  artifactId: string
): {
  downloadSizeInBytes: number;
  diskSizeInBytes: number;
  supportsCloudSaves: boolean;
  version: string;
} {
  if (
    !isRecord(value) ||
    !isRecord(value.game) ||
    value.game.app_name !== artifactId
  )
    throw new EpicManagedError("not-installable");
  const game = value.game;
  const manifest = value.manifest;
  if (
    game.is_dlc !== false ||
    (isRecord(manifest) && manifest.is_preloaded === true)
  )
    throw new EpicManagedError("not-installable");
  const external = game.external_activation;
  if (
    typeof external === "string" &&
    external.trim().length > 0 &&
    external !== "No"
  )
    throw new EpicManagedError("external-launcher-required");
  if (!isRecord(manifest)) throw new EpicManagedError("not-installable");
  if (typeof game.version !== "string" || !game.version)
    throw new EpicManagedError("invalid-response");
  if (
    (external !== false &&
      external !== null &&
      external !== undefined &&
      external !== "No") ||
    manifest.is_preloaded !== false
  )
    throw new EpicManagedError("not-installable");
  const downloadSize = manifest.download_size;
  const diskSize = manifest.disk_size;
  if (
    !Number.isSafeInteger(downloadSize) ||
    Number(downloadSize) < 0 ||
    !Number.isSafeInteger(diskSize) ||
    Number(diskSize) <= 0
  )
    throw new EpicManagedError("invalid-response");
  return {
    downloadSizeInBytes: Number(downloadSize),
    diskSizeInBytes: Number(diskSize),
    supportsCloudSaves: game.cloud_saves_supported === true,
    version: game.version,
  };
}

export const EPIC_MAX_SELECTIVE_PACKS = 64;

export const EPIC_MAX_PACK_TAGS = 64;

export const EPIC_PACK_NAME_MAX_LENGTH = 128;

export const EPIC_INSTALL_TAG_MAX_LENGTH = 128;

export const EPIC_SELECTION_ID_MAX_LENGTH = 64;

export const EPIC_INSTALL_TAG_PATTERN = new RegExp(
  `^[A-Za-z0-9_.-]{0,${EPIC_INSTALL_TAG_MAX_LENGTH}}$`
);

export const EPIC_SELECTION_ID_PATTERN = new RegExp(
  `^[A-Za-z0-9_.-]{1,${EPIC_SELECTION_ID_MAX_LENGTH}}$`
);

export const EPIC_MAX_INSTALL_TAGS = 256;

export const isEpicInstallTag = (value: unknown): value is string =>
  typeof value === "string" && EPIC_INSTALL_TAG_PATTERN.test(value);

export const isEpicSelectionId = (value: unknown): value is string =>
  typeof value === "string" && EPIC_SELECTION_ID_PATTERN.test(value);

export const isByteCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;

export function parseEpicSelectiveInstall(
  value: unknown
): EpicSelectiveInstall | undefined {
  if (
    !isRecord(value) ||
    !Array.isArray(value.required_tags) ||
    value.required_tags.length > EPIC_MAX_PACK_TAGS ||
    !value.required_tags.every(isEpicInstallTag) ||
    !isByteCount(value.download_size) ||
    !isByteCount(value.disk_size) ||
    !Array.isArray(value.packs) ||
    !value.packs.length ||
    value.packs.length > EPIC_MAX_SELECTIVE_PACKS
  )
    return undefined;
  const packs: EpicSelectivePack[] = [];
  for (const pack of value.packs) {
    if (
      !isRecord(pack) ||
      !isEpicSelectionId(pack.id) ||
      pack.id === "__required" ||
      packs.some((existing) => existing.id === pack.id) ||
      typeof pack.name !== "string" ||
      !pack.name.trim() ||
      pack.name.length > EPIC_PACK_NAME_MAX_LENGTH ||
      !Array.isArray(pack.tags) ||
      !pack.tags.length ||
      pack.tags.length > EPIC_MAX_PACK_TAGS ||
      !pack.tags.every(isEpicInstallTag) ||
      !isByteCount(pack.download_size) ||
      !isByteCount(pack.disk_size)
    )
      return undefined;
    packs.push({
      id: pack.id,
      name: pack.name.trim(),
      tags: [...pack.tags],
      downloadSizeInBytes: pack.download_size,
      diskSizeInBytes: pack.disk_size,
    });
  }
  return {
    requiredTags: [...value.required_tags],
    downloadSizeInBytes: value.download_size,
    diskSizeInBytes: value.disk_size,
    packs,
  };
}

export function validateEpicDlcMetadata(
  value: unknown,
  target: EpicManagedTarget,
  dlc: EpicSnapshotDlc,
  base: { artifactId: string; objectId: string }
): Record<string, unknown> {
  const [baseNamespace, baseCatalogItemId] = base.objectId.split(":");
  if (
    !isRecord(value) ||
    value.app_name !== target.artifactId ||
    target.artifactId !== dlc.artifactId ||
    !isRecord(value.metadata)
  )
    throw new EpicManagedError("invalid-artifact");
  const metadata = value.metadata;
  const main = metadata.mainGameItem;
  const release =
    isRecord(main) && Array.isArray(main.releaseInfo)
      ? main.releaseInfo[0]
      : undefined;
  if (
    metadata.namespace !== dlc.namespace ||
    metadata.id !== dlc.catalogItemId ||
    !isRecord(main) ||
    main.id !== baseCatalogItemId ||
    (main.namespace !== undefined && main.namespace !== baseNamespace) ||
    !isRecord(release) ||
    release.appId !== base.artifactId ||
    !Array.isArray(metadata.categories) ||
    !metadata.categories.some(
      (category) => isRecord(category) && category.path === "addons"
    ) ||
    metadata.categories.some(
      (category) => isRecord(category) && category.path === "addons/launchable"
    )
  )
    throw new EpicManagedError("not-installable");
  const asset = isRecord(value.asset_infos)
    ? value.asset_infos[target.platform]
    : undefined;
  if (
    !isRecord(asset) ||
    asset.app_name !== target.artifactId ||
    asset.namespace !== dlc.namespace ||
    asset.catalog_item_id !== dlc.catalogItemId
  )
    throw new EpicManagedError("invalid-artifact");
  return value;
}

export function parseEpicDlcInstallInfo(
  value: unknown,
  artifactId: string
): { downloadSizeInBytes: number; diskSizeInBytes: number; version: string } {
  const game = isRecord(value) ? value.game : undefined;
  const manifest = isRecord(value) ? value.manifest : undefined;
  if (
    !isRecord(game) ||
    game.app_name !== artifactId ||
    game.is_dlc !== true ||
    typeof game.version !== "string" ||
    !game.version ||
    !isRecord(manifest) ||
    manifest.is_preloaded !== false ||
    !isByteCount(manifest.download_size) ||
    !isByteCount(manifest.disk_size) ||
    Number(manifest.disk_size) === 0
  )
    throw new EpicManagedError("not-installable");
  return {
    downloadSizeInBytes: manifest.download_size,
    diskSizeInBytes: manifest.disk_size,
    version: game.version,
  };
}

export function forgetEpicInstalledEntries(
  installed: Record<string, unknown>,
  artifactId: string
) {
  const game = installed[artifactId];
  const installPath =
    isRecord(game) && typeof game.install_path === "string"
      ? path.resolve(game.install_path)
      : null;
  delete installed[artifactId];
  if (!installPath) return;
  for (const [key, entry] of Object.entries(installed))
    if (
      isRecord(entry) &&
      entry.is_dlc === true &&
      typeof entry.install_path === "string" &&
      path.resolve(entry.install_path) === installPath
    )
      delete installed[key];
}

export const epicSelectionOptions = (
  prepared: EpicPreparedInstallation,
  installedDlcs: Map<string, string>
): Partial<EpicGameInstallOption> => ({
  ...(prepared.selective
    ? {
        components: prepared.selective.packs.map(
          ({ id, name, downloadSizeInBytes, diskSizeInBytes }) => ({
            id,
            name,
            downloadSizeInBytes,
            diskSizeInBytes,
          })
        ),
        requiredDownloadSizeInBytes: prepared.selective.downloadSizeInBytes,
        requiredDiskSizeInBytes: prepared.selective.diskSizeInBytes,
      }
    : {}),
  ...(prepared.dlcs?.length
    ? {
        dlcs: prepared.dlcs.map((dlc) => ({
          artifactId: dlc.artifactId,
          name: dlc.name,
          downloadSizeInBytes: dlc.downloadSizeInBytes,
          diskSizeInBytes: dlc.diskSizeInBytes,
          installed: installedDlcs.has(dlc.artifactId),
        })),
      }
    : {}),
});
