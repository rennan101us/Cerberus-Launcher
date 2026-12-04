import path from "node:path";
import type { EpicGameInstallOptions, EpicInstallPlatform, EpicLocalOwner } from "../../../../types/epic-managed.types";
import type { EpicSyncContext } from "../sync-orchestrator";
import { isEpicObjectId } from "../library-normalizer.js";
import { withEpicTiming } from "../timing.js";
import { epicManagedInstallationSupport } from "../managed-platform.js";
import { EPIC_MAX_ARTIFACTS, EPIC_INSTALL_OPTIONS_CACHE_MAX_ENTRIES } from "../constants.js";
import { EpicManagedError, epicOwnerMatches, type EpicManagedTarget, type LegendaryManagedRuntime } from "../legendary-managed-runtime.js";
import { waitWithSignal, isSafeEpicArtifact, epicManagedTarget, readManagedJson, validateEpicMetadata } from "./installation-shared";
import type { EpicOwnedGame, EpicPreparationReceipt, InstallationOptions, SharedEpicRequest } from "./installation-shared";

export class EpicInstallationServiceLayer1 {
  readonly runtime: LegendaryManagedRuntime;

  protected readonly optionsCache = new Map<
    string,
    SharedEpicRequest<EpicGameInstallOptions>
  >();

  protected readonly preparations = new Map<string, EpicPreparationReceipt>();

  constructor(protected readonly options: InstallationOptions) {
    this.runtime = options.runtime;
  }

  protected pruneCache<T>(cache: Map<string, SharedEpicRequest<T>>) {
    for (const [key, entry] of cache)
      if (
        entry.expiresAt <= Date.now() ||
        entry.controller.signal.aborted ||
        !this.options.current(entry.context)
      ) {
        cache.delete(key);
        if (!entry.settled) entry.controller.abort();
      }
  }

  protected createRequest<T>(
    cache: Map<string, SharedEpicRequest<T>>,
    key: string,
    context: EpicSyncContext,
    ttl: number,
    task: (signal: AbortSignal) => Promise<T>,
    cacheable: (value: T) => boolean = () => true
  ): SharedEpicRequest<T> {
    const controller = new AbortController();
    const entry: SharedEpicRequest<T> = {
      context,
      controller,
      expiresAt: Infinity,
      waiters: 0,
      settled: false,
      promise: Promise.resolve().then(() => task(controller.signal)),
    };
    entry.promise = entry.promise.then(
      (value) => {
        entry.settled = true;
        entry.value = value;
        if (!controller.signal.aborted && cacheable(value))
          entry.expiresAt = Date.now() + ttl;
        else if (cache.get(key) === entry) cache.delete(key);
        return value;
      },
      (error) => {
        entry.settled = true;
        if (cache.get(key) === entry) cache.delete(key);
        throw error;
      }
    );
    cache.set(key, entry);
    while (cache.size > EPIC_INSTALL_OPTIONS_CACHE_MAX_ENTRIES)
      cache.delete(cache.keys().next().value!);
    return entry;
  }

  protected async waitForRequest<T>(
    cache: Map<string, SharedEpicRequest<T>>,
    key: string,
    entry: SharedEpicRequest<T>,
    signal: AbortSignal
  ): Promise<T> {
    entry.waiters++;
    try {
      return await waitWithSignal(entry.promise, signal);
    } finally {
      entry.waiters--;
      // Closing one modal cannot cancel another consumer of the same preview.
      if (!entry.settled && entry.waiters === 0) {
        if (cache.get(key) === entry) cache.delete(key);
        entry.controller.abort(signal.reason);
      }
    }
  }

  assertPlatform(platform: EpicInstallPlatform) {
    const support = epicManagedInstallationSupport(
      this.options.platform ?? process.platform,
      this.options.architecture ?? process.arch
    );
    if (!support.available)
      throw new EpicManagedError(support.reason ?? "unsupported-platform");
    if (platform !== "Windows")
      throw new EpicManagedError("unsupported-platform");
  }

  async metadata(
    target: EpicManagedTarget,
    objectId?: string
  ): Promise<Record<string, unknown>> {
    if (!isSafeEpicArtifact(target.artifactId))
      throw new EpicManagedError("invalid-artifact");
    const value = await withEpicTiming("installation.metadata-read", () =>
      readManagedJson(
        path.join(
          this.runtime.workspace(target),
          "metadata",
          `${target.artifactId}.json`
        )
      )
    );
    return validateEpicMetadata(value, target, objectId);
  }

  async captureLocal(
    objectId: string,
    signal: AbortSignal
  ): Promise<EpicOwnedGame> {
    if (!isEpicObjectId(objectId))
      throw new EpicManagedError("invalid-artifact");
    const context = this.options.captureLocal?.();
    if (!context || signal.aborted)
      throw new EpicManagedError("stale-connection");
    const game = await withEpicTiming("installation.local-game", () =>
      this.options.getGame(objectId)
    );
    const owner: EpicLocalOwner = {
      environment: context.auth.environment,
      userId: context.auth.userId,
      epicAccountId: context.connection.epicAccountId,
    };
    if (
      !game ||
      game.isDeleted ||
      game.shop !== "epic" ||
      game.objectId !== objectId ||
      !game.hasActiveEpicImport ||
      game.epicImportScope?.environment !== owner.environment ||
      game.epicImportScope.userId !== owner.userId ||
      game.epicImportScope.connectionId !== context.connection.connectionId ||
      !game.epicInstallation ||
      !epicOwnerMatches(game.epicInstallation.owner, owner) ||
      !isSafeEpicArtifact(game.epicInstallation.artifactId)
    )
      throw new EpicManagedError("game-not-owned");
    const owned = {
      ...context,
      game,
      owner,
      artifactIds: [game.epicInstallation.artifactId],
      dlcs: [],
    };
    const target = {
      ...epicManagedTarget(
        owned,
        game.epicInstallation.artifactId,
        game.epicInstallation.platform
      ),
      localOnly: true as const,
    };
    this.assertPlatform(target.platform);
    await this.metadata(target, objectId);
    this.runtime.assertCurrent(target, signal);
    return owned;
  }

  async capture(objectId: string, signal: AbortSignal): Promise<EpicOwnedGame> {
    if (!isEpicObjectId(objectId))
      throw new EpicManagedError("invalid-artifact");
    const context = await withEpicTiming("installation.connection", () =>
      waitWithSignal(this.options.capture(), signal)
    );
    if (signal.aborted || !this.options.current(context))
      throw new EpicManagedError("operation-cancelled");
    const game = await withEpicTiming("installation.local-game", () =>
      this.options.getGame(objectId)
    );
    if (
      !game ||
      game.isDeleted ||
      game.shop !== "epic" ||
      game.objectId !== objectId ||
      !game.hasActiveEpicImport ||
      game.epicImportScope?.environment !== context.auth.environment ||
      game.epicImportScope.userId !== context.auth.userId ||
      game.epicImportScope.connectionId !== context.connection.connectionId
    )
      throw new EpicManagedError("game-not-owned");
    const owned = await withEpicTiming("installation.ownership", () =>
      this.options.ownGame(context, objectId, signal)
    );
    if (signal.aborted || !this.options.current(context))
      throw new EpicManagedError("operation-cancelled");
    if (
      !owned?.epicImport ||
      owned.epicImport.connectionId !== context.connection.connectionId ||
      !owned.epicImport.artifactIds.length ||
      owned.epicImport.artifactIds.length > EPIC_MAX_ARTIFACTS ||
      !owned.epicImport.artifactIds.every(isSafeEpicArtifact)
    )
      throw new EpicManagedError("game-not-owned");
    return {
      ...context,
      game,
      artifactIds: [...new Set(owned.epicImport.artifactIds)].sort(
        (left, right) => left.localeCompare(right, "en")
      ),
      dlcs: owned.epicImport.dlcs ?? [],
      owner: {
        environment: context.auth.environment,
        userId: context.auth.userId,
        epicAccountId: context.connection.epicAccountId,
      },
    };
  }

  protected assertAlias(owned: EpicOwnedGame, target: EpicManagedTarget) {
    this.assertPlatform(target.platform);
    if (
      !owned.artifactIds.includes(target.artifactId) ||
      !isSafeEpicArtifact(target.artifactId) ||
      !epicOwnerMatches(owned.owner, target.owner)
    )
      throw new EpicManagedError("invalid-artifact");
  }

  protected optionsKey(context: EpicSyncContext, objectId: string) {
    return JSON.stringify([
      context.auth.environment,
      context.auth.userId,
      context.auth.generation,
      context.connection.epicAccountId,
      context.connection.connectionId,
      objectId,
      "Windows",
    ]);
  }
}
