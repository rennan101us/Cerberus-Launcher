import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { app } from "electron";
import type { Game, UserPreferences } from "@types";
import type { EpicLocalOwner } from "../../../../types/epic-managed.types";
import { db, levelKeys } from "@main/level";
import { SystemPath } from "../../system-path";
import { Wine } from "../../wine";
import { type UmuProcessHandle } from "../../umu-supervised-process";
import { EpicManagedError, managedWorkspacePath, type EpicManagedTarget } from "../legendary-managed-runtime";
import type { UmuStatusListener } from "../../umu-launch-monitor";
import { EPIC_LINUX_RECEIPT_FILE, EPIC_LINUX_RECEIPT_MAX_BYTES, EPIC_LINUX_RECEIPT_SCHEMA } from "../linux-runtime-constants";
import { epicLinuxPrefixKey } from "../linux-runtime-protocol";

export interface PreparedEpicLinuxContext {
  pythonRunnerPath: string;
  umuBinaryPath: string;
  umuVersion: string;
  umuFingerprint: string;
  installPath: string;
  protonPath: string;
  protonFingerprint: string;
  winePrefixPath: string;
  prefixGeneration: string;
  gameId: string;
  store: "egs";
  offline: boolean;
}

export interface PreparationOptions {
  signal: AbortSignal;
  offline?: boolean;
  buildVersion?: string;
  installPath?: string;
  onStatus?: UmuStatusListener;
}

export interface LinuxReceipt {
  schemaVersion: number;
  umuVersion: string;
  umuFingerprint: string;
  artifactId: string;
  platform: "Windows";
  buildVersion: string | null;
  installPath: string;
  winePrefixPath: string;
  prefixGeneration: string;
  protonPath: string;
  protonFingerprint: string;
  prerequisite?: string;
}

export const prefixQueues = new Map<string, Promise<unknown>>();

export const activePrefixes = new Map<string, string>();

export interface PendingPrefixCleanup {
  handles: Set<UmuProcessHandle>;
  release?: () => void;
  retry?: Promise<void>;
}

export const pendingPrefixCleanups = new Map<string, PendingPrefixCleanup>();

export interface EpicLinuxPrefixLease {
  id: string;
  release(): void;
}

export const assertSignal = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new EpicManagedError("operation-cancelled");
};

export const privateJson = async (file: string): Promise<unknown> => {
  const info = await fs.lstat(file);
  if (
    !info.isFile() ||
    info.isSymbolicLink() ||
    info.size > EPIC_LINUX_RECEIPT_MAX_BYTES
  )
    throw new EpicManagedError("invalid-path");
  return JSON.parse(await fs.readFile(file, "utf8"));
};

export async function writePrivateJson(file: string, value: unknown) {
  const directory = path.dirname(file);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const info = await fs.lstat(directory);
  if (!info.isDirectory() || info.isSymbolicLink())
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

export const fileHash = async (file: string, signal?: AbortSignal) => {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file, { signal }))
    hash.update(chunk);
  return hash.digest("hex");
};

export async function serializePrefix<T>(
  prefix: string,
  signal: AbortSignal,
  operation: () => Promise<T>
) {
  const previous = prefixQueues.get(prefix) ?? Promise.resolve();
  let started = false;
  const pending = previous
    .catch(() => undefined)
    .then(async () => {
      assertSignal(signal);
      started = true;
      return operation();
    });
  prefixQueues.set(prefix, pending);
  void pending
    .finally(() => {
      if (prefixQueues.get(prefix) === pending) prefixQueues.delete(prefix);
    })
    .catch(() => undefined);
  let abort!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    // A queued waiter can leave immediately. An executing operation owns its
    // process lease until its signal handler confirms termination.
    abort = () => {
      if (!started) reject(new EpicManagedError("operation-cancelled"));
    };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
  try {
    return await Promise.race([pending, cancelled]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

export type ReceiptTarget = Pick<
  EpicManagedTarget,
  "owner" | "artifactId" | "platform"
>;

export const receiptPath = (target: ReceiptTarget) =>
  path.join(
    managedWorkspacePath(
      SystemPath.getPath("userData"),
      target.owner,
      target.artifactId,
      target.platform
    ),
    EPIC_LINUX_RECEIPT_FILE
  );

export const prerequisiteHelperPath = () =>
  app.isPackaged
    ? path.join(process.resourcesPath, "epic", "epic-prerequisite-runner.exe")
    : path.join(
        __dirname,
        "..",
        "..",
        "binaries",
        "epic-prerequisite-runner",
        "x64",
        "epic-prerequisite-runner.exe"
      );

export async function loadReceipt(
  target: ReceiptTarget
): Promise<LinuxReceipt | null> {
  try {
    const value = (await privateJson(receiptPath(target))) as LinuxReceipt;
    return value?.schemaVersion === EPIC_LINUX_RECEIPT_SCHEMA &&
      typeof value.protonPath === "string" &&
      typeof value.winePrefixPath === "string" &&
      typeof value.prefixGeneration === "string" &&
      typeof value.protonFingerprint === "string" &&
      typeof value.umuVersion === "string" &&
      typeof value.umuFingerprint === "string" &&
      typeof value.installPath === "string" &&
      path.isAbsolute(value.installPath) &&
      value.artifactId === target.artifactId &&
      value.platform === target.platform &&
      (value.buildVersion === null || typeof value.buildVersion === "string")
      ? value
      : null;
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code === "ENOENT" ||
      error instanceof SyntaxError
    )
      return null;
    throw error;
  }
}

export async function getEpicLinuxLastPreparedPrefix(
  game: Game
): Promise<string | null> {
  const installed = game.epicInstallation;
  if (!installed || installed.platform !== "Windows") return null;
  const receipt = await loadReceipt({
    owner: installed.owner,
    artifactId: installed.artifactId,
    platform: installed.platform,
  });
  if (!receipt || !path.isAbsolute(receipt.winePrefixPath)) return null;
  return Wine.resolvePrefixPath(receipt.winePrefixPath);
}

export async function preferences() {
  return db
    .get<
      string,
      UserPreferences | null
    >(levelKeys.userPreferences, { valueEncoding: "json" })
    .catch(() => null);
}

export async function resolveEpicLinuxPrefixPath(
  game: Game,
  owner: EpicLocalOwner,
  artifactId: string
) {
  const configured = await preferences();
  const root =
    configured?.defaultWinePrefixPath ??
    Wine.getDefaultPrefixPath() ??
    path.join(SystemPath.getPath("userData"), "wine-prefixes");
  const requested =
    game.winePrefixPath ||
    path.join(root, "epic", epicLinuxPrefixKey(owner, artifactId));
  const resolved = await Wine.resolvePrefixPath(requested);
  if (!resolved || !path.isAbsolute(resolved))
    throw new EpicManagedError("compatibility-prefix-invalid");
  return resolved;
}
