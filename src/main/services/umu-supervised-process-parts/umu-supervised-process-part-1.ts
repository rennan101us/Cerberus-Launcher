import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { EPIC_LINUX_INVOCATION_ENV, EPIC_LINUX_PROCESS_SNAPSHOT_ATTEMPTS } from "../epic/linux-runtime-constants.js";
import { inspectLinuxPrefixProcesses } from "./umu-supervised-process-part-2";

export interface UmuProcessHandle {
  pid: number;
  invocationId: string;
  rootStartTime?: string;
  exited: Promise<{ code: number | null; signal: NodeJS.Signals | null }>;
  output: Promise<{ stdout: string; stderr: string }>;
  /** Resolves only after natural wrapper and attributed descendant exit. */
  waitForTreeExit(): Promise<void>;
  terminate(): Promise<void>;
}

export interface SupervisedUmuOptions {
  executable: string;
  args: string[];
  cwd: string;
  environment: NodeJS.ProcessEnv;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Only unauthenticated bootstrap/path requests may capture output. */
  captureOutput?: boolean;
  onLine?: (line: string) => void;
  spawnProcess?: typeof spawn;
}

export interface ProcessIdentity {
  pid: number;
  parentPid: number;
  startTime: string;
  state: string;
}

export function parseLinuxProcessIdentity(
  pid: number,
  stat: string
): ProcessIdentity {
  const end = stat.lastIndexOf(")");
  const fields = stat
    .slice(end + 2)
    .trim()
    .split(/\s+/);
  if (end < 0 || fields.length < 20 || !/^\d+$/.test(fields[19]))
    throw new Error("invalid-response");
  return {
    pid,
    state: fields[0],
    parentPid: Number(fields[1]),
    startTime: fields[19],
  };
}

export const failure = (code: string) => Object.assign(new Error(code), { code });

export const pause = (duration: number) =>
  new Promise<void>((done) => setTimeout(done, duration));

export type ProcessFilesystem = Pick<
  typeof fs,
  "readdir" | "stat" | "readFile" | "realpath"
>;

export interface ProcessSnapshot {
  pid: number;
  identity?: ProcessIdentity;
  environment?: string[];
  complete: boolean;
}

export const processGone = (error: unknown) =>
  ["ENOENT", "ESRCH"].includes((error as NodeJS.ErrnoException).code ?? "");

export async function readProcessSnapshot(
  pid: number,
  filesystem: ProcessFilesystem
): Promise<ProcessSnapshot | null> {
  // Retry a reused PID once rather than attaching an old environment to its
  // replacement. Persistent churn provides no token or prefix evidence.
  for (
    let attempt = 0;
    attempt < EPIC_LINUX_PROCESS_SNAPSHOT_ATTEMPTS;
    attempt++
  ) {
    let identity: ProcessIdentity | undefined;
    let environment: string[] | undefined;
    try {
      const directory = `/proc/${pid}`;
      const info = await filesystem.stat(directory);
      if (process.getuid && info.uid !== process.getuid()) return null;
      identity = parseLinuxProcessIdentity(
        pid,
        await filesystem.readFile(`${directory}/stat`, "utf8")
      );
      if (identity.state === "Z") return null;
      try {
        environment = (await filesystem.readFile(`${directory}/environ`))
          .toString()
          .split("\0");
      } catch (error) {
        if (processGone(error)) return null;
      }
      const after = parseLinuxProcessIdentity(
        pid,
        await filesystem.readFile(`${directory}/stat`, "utf8")
      );
      if (identity.startTime !== after.startTime) {
        if (attempt === 0) continue;
        return { pid, identity: after, complete: false };
      }
      return { pid, identity: after, environment, complete: !!environment };
    } catch (error) {
      if (processGone(error)) return null;
      // Partial observations matter only after attribution. A protected desktop
      // daemon belonging to this UID is not evidence about any Wine prefix.
      return { pid, identity, environment, complete: false };
    }
  }
  return null;
}

export async function processSnapshots(filesystem: ProcessFilesystem) {
  // Dirent conversion can lstat an already vanished PID and reject the entire
  // enumeration. Names suffice; disappearing processes are handled per PID.
  const entries = await filesystem.readdir("/proc");
  const snapshots = await Promise.all(
    entries
      .filter((entry) => /^\d+$/.test(entry))
      .map((entry) => readProcessSnapshot(Number(entry), filesystem))
  );
  return snapshots.filter((entry): entry is ProcessSnapshot => entry !== null);
}

export async function inspectLinuxInvocationProcesses(
  invocationId: string,
  known: Map<number, string>,
  filesystem: ProcessFilesystem = fs
): Promise<ProcessIdentity[]> {
  const snapshots = await processSnapshots(filesystem);
  const candidates: ProcessSnapshot[] = [];
  const tagged = new Set<number>();
  for (const snapshot of snapshots) {
    if (!snapshot.identity) {
      if (known.has(snapshot.pid)) throw failure("cleanup-failed");
      continue;
    }
    if (
      known.has(snapshot.pid) &&
      known.get(snapshot.pid) !== snapshot.identity.startTime
    )
      known.delete(snapshot.pid);
    candidates.push(snapshot);
    if (
      snapshot.environment?.includes(
        `${EPIC_LINUX_INVOCATION_ENV}=${invocationId}`
      )
    )
      tagged.add(snapshot.pid);
  }
  const selected = new Map<number, ProcessSnapshot>();
  for (const candidate of candidates) {
    if (
      tagged.has(candidate.pid) ||
      known.get(candidate.pid) === candidate.identity!.startTime
    )
      selected.set(candidate.pid, candidate);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const candidate of candidates) {
      if (
        !selected.has(candidate.pid) &&
        selected.has(candidate.identity!.parentPid)
      ) {
        selected.set(candidate.pid, candidate);
        changed = true;
      }
    }
  }
  // Record descendants before reporting an incomplete snapshot: a child can
  // become reparented before the next scan, including during privileged exec.
  for (const candidate of selected.values())
    known.set(candidate.pid, candidate.identity!.startTime);
  if ([...selected.values()].some((candidate) => !candidate.complete))
    throw failure("cleanup-failed");
  return [...selected.values()].map((candidate) => candidate.identity!);
}

export const observedPrefixes = new Map<string, Map<number, string>>();

export async function hasLinuxPrefixProcesses(prefix: string) {
  if (process.platform !== "linux") return false;
  const canonical = await fs
    .realpath(prefix)
    .catch(() => path.posix.resolve(prefix));
  const known = observedPrefixes.get(canonical) ?? new Map<number, string>();
  observedPrefixes.set(canonical, known);
  try {
    return await inspectLinuxPrefixProcesses(canonical, fs, known);
  } finally {
    if (!known.size && observedPrefixes.get(canonical) === known)
      observedPrefixes.delete(canonical);
  }
}
