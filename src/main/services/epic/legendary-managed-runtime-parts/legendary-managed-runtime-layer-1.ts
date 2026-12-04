import fs from "node:fs/promises";
import path from "node:path";
import type { EpicSessionBundle } from "../store";
import { validateLegendarySession, validateLegendaryVersion } from "../auth-protocol.js";
import { EPIC_SESSION_MAX_FILE_BYTES } from "../legendary-auth.js";
import { EpicTargetRuntime, type EpicTargetBase } from "../target-runtime.js";
import { queueEpicOperation } from "../operation-queue.js";
import { withEpicTiming } from "../timing.js";
import { EpicManagedError, managedWorkspacePath, executeManagedLegendary } from "./legendary-managed-runtime-shared";
import type { EpicManagedTarget, ManagedRuntimeOptions } from "./legendary-managed-runtime-shared";

export class LegendaryManagedRuntimeLayer1 {
  protected readonly queues = new Map<string, Promise<unknown>>();

  protected readonly active = new Map<AbortController, Promise<unknown>>();

  protected readonly targeted: EpicTargetRuntime;

  current(target: EpicManagedTarget) {
    return this.options.current(target);
  }

  workspace(
    target: Pick<EpicManagedTarget, "owner" | "artifactId" | "platform">
  ) {
    return managedWorkspacePath(
      this.options.userData,
      target.owner,
      target.artifactId,
      target.platform
    );
  }

  protected async prepareDirectory(directory: string) {
    const managedRoot = path.join(this.options.userData, "epic-managed");
    for (const item of [managedRoot, path.dirname(directory), directory]) {
      await fs.mkdir(item, { recursive: true, mode: 0o700 });
      const stat = await fs.lstat(item);
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new EpicManagedError("invalid-path");
      await fs.chmod(item, 0o700);
    }
    const config = path.join(directory, "config.ini");
    try {
      const stat = await fs.lstat(config);
      if (!stat.isFile() || stat.isSymbolicLink())
        throw new EpicManagedError("invalid-path");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    await fs.writeFile(
      config,
      "[Legendary]\ndisable_update_check = true\ndisable_update_notice = true\ndisable_auto_aliasing = true\n",
      { mode: 0o600 }
    );
  }

  async serializeLocalWorkspace<T>(
    target: Pick<EpicManagedTarget, "owner" | "artifactId" | "platform">,
    task: (directory: string) => Promise<T>,
    signal?: AbortSignal
  ): Promise<T> {
    const directory = this.workspace(target);
    const { queued, result } = queueEpicOperation(
      this.queues.get(directory),
      async () => {
        await withEpicTiming("runtime.workspace.prepare", () =>
          this.prepareDirectory(directory)
        );
        if (signal?.aborted) throw new EpicManagedError("operation-cancelled");
        return task(directory);
      },
      signal,
      { queue: "workspace" }
    );
    this.queues.set(directory, queued);
    void queued
      .finally(() => {
        if (this.queues.get(directory) === queued)
          this.queues.delete(directory);
      })
      .catch(() => undefined);
    return result;
  }

  assertCurrent(target: EpicManagedTarget, signal?: AbortSignal) {
    if (signal?.aborted || !this.current(target))
      throw new EpicManagedError("operation-cancelled");
  }

  async serializeWorkspace<T>(
    target: EpicManagedTarget,
    task: (directory: string) => Promise<T>,
    signal?: AbortSignal
  ): Promise<T> {
    return this.serializeLocalWorkspace(
      target,
      async (directory) => {
        this.assertCurrent(target, signal);
        return task(directory);
      },
      signal
    );
  }

  constructor(protected readonly options: ManagedRuntimeOptions) {
    this.targeted = new EpicTargetRuntime({
      userData: options.userData,
      command:
        options.managedCommand ??
        (async () => {
          throw new EpicManagedError("legendary-unavailable");
        }),
      session: options.session,
      execute: options.execute ?? executeManagedLegendary,
      supervisorDirectory: options.supervisorDirectory,
      current: (target) => this.current(target),
      workspace: (target) => this.workspace(target),
      serialize: (target, task, signal) =>
        this.serializeWorkspace(target, task, signal),
      active: this.active,
    });
  }

  inspect(
    target: EpicManagedTarget,
    objectId: string,
    signal: AbortSignal,
    cached?: { manifest?: unknown },
    base?: EpicTargetBase
  ) {
    return this.targeted.inspect(target, objectId, signal, cached, base);
  }

  streamInstall(
    target: EpicManagedTarget,
    objectId: string,
    prepared: { manifest?: unknown },
    args: string[],
    options: {
      signal: AbortSignal;
      onLine: (line: string) => void;
      dlc?: EpicTargetBase;
    }
  ) {
    return this.targeted.streamInstall(
      target,
      objectId,
      prepared,
      args,
      options
    );
  }

  refreshSession(
    auth: EpicManagedTarget["auth"],
    connection: EpicManagedTarget["connection"],
    bundle: EpicSessionBundle,
    signal: AbortSignal
  ) {
    return this.targeted.refresh(auth, connection, bundle, signal);
  }

  protected async credentials(directory: string, bundle: EpicSessionBundle) {
    return withEpicTiming("runtime.credentials.write", async () => {
      for (const [name, value] of [
        ["user.json", validateLegendarySession(bundle.user)],
        ["version.json", validateLegendaryVersion(bundle.version)],
      ] as const) {
        const contents = JSON.stringify(value);
        if (Buffer.byteLength(contents) > EPIC_SESSION_MAX_FILE_BYTES)
          throw new EpicManagedError("invalid-response");
        await fs.rm(path.join(directory, name), { force: true });
        await fs.writeFile(path.join(directory, name), contents, {
          mode: 0o600,
          flag: "wx",
        });
      }
    });
  }

  protected async saveSession(
    directory: string,
    target: EpicManagedTarget,
    save: (bundle: EpicSessionBundle) => Promise<void>
  ) {
    return withEpicTiming("runtime.session.save", async () => {
      const read = async (name: string) => {
        const file = path.join(directory, name);
        const stat = await fs.lstat(file);
        if (
          !stat.isFile() ||
          stat.isSymbolicLink() ||
          stat.size > EPIC_SESSION_MAX_FILE_BYTES
        )
          throw new EpicManagedError("invalid-response");
        return JSON.parse(await fs.readFile(file, "utf8"));
      };
      const user = validateLegendarySession(await read("user.json"));
      const version = validateLegendaryVersion(await read("version.json"));
      if (String(user.account_id).toLowerCase() !== target.owner.epicAccountId)
        throw new EpicManagedError("different-account");
      if (Date.parse(user.expires_at as string) > Date.now())
        await save({ user, version });
    });
  }

  protected async clearCredentials(directory: string) {
    return withEpicTiming("runtime.credentials.cleanup", async () => {
      const results = await Promise.allSettled(
        ["user.json", "version.json", "managed-request.json"].map((name) =>
          fs.rm(path.join(directory, name), { force: true })
        )
      );
      if (results.some((result) => result.status === "rejected"))
        throw new EpicManagedError("cleanup-failed");
    });
  }
}
