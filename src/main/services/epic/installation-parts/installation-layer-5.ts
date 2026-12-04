import type { EpicGameInstallOption, EpicGameInstallOptions, EpicLocalOwner } from "../../../../types/epic-managed.types";
import type { EpicSyncContext } from "../sync-orchestrator";
import { isEpicObjectId } from "../library-normalizer.js";
import { markEpicTiming, withEpicTiming } from "../timing.js";
import { EPIC_INSTALL_OPTIONS_CACHE_MS, EPIC_INSTALL_OPTIONS_TIMEOUT_MS, EPIC_DLC_INSPECTION_RESERVE_MS } from "../constants.js";
import { EpicManagedError, epicManagedErrorCode } from "../legendary-managed-runtime.js";
import { EpicInstallationServiceLayer4 } from "./installation-layer-4";
import { abortError, waitWithSignal, epicSelectionOptions } from "./installation-shared";

export class EpicInstallationServiceLayer5 extends EpicInstallationServiceLayer4 {
  protected async loadOptions(
    objectId: string,
    signal: AbortSignal,
    deadline: number,
    expectedContext?: EpicSyncContext
  ): Promise<EpicGameInstallOptions> {
    try {
      this.assertPlatform("Windows");
      const owned = await this.capture(objectId, signal);
      if (
        expectedContext &&
        (!this.options.current(expectedContext) ||
          this.optionsKey(expectedContext, objectId) !==
            this.optionsKey(owned, objectId))
      )
        throw new EpicManagedError("operation-cancelled");
      const options: EpicGameInstallOption[] = [];
      markEpicTiming("installation.aliases", {
        count: owned.artifactIds.length,
      });
      let invalid: unknown;
      const dlcDeadline = deadline - EPIC_DLC_INSPECTION_RESERVE_MS;
      for (const artifactId of owned.artifactIds) {
        try {
          const prepared = await withEpicTiming("installation.prepare", () =>
            this.prepare(owned, artifactId, "Windows", signal, {
              deadline: dlcDeadline,
            })
          );
          const installed = await this.readInstalledForRepair(
            prepared.target,
            objectId
          );
          options.push({
            preparationId: prepared.preparationId,
            artifactId,
            platform: "Windows",
            downloadSizeInBytes: prepared.downloadSizeInBytes,
            diskSizeInBytes: prepared.diskSizeInBytes,
            supportsCloudSaves: prepared.supportsCloudSaves,
            installed: !!installed,
            publishedVersion: prepared.version,
            installedVersion: installed?.version ?? null,
            ...epicSelectionOptions(
              prepared,
              installed
                ? await this.readInstalledDlcs(
                    prepared.target,
                    installed.installPath
                  )
                : new Map()
            ),
          });
        } catch (error) {
          if (
            error instanceof EpicManagedError &&
            [
              "invalid-artifact",
              "not-installable",
              "external-launcher-required",
            ].includes(error.code)
          )
            invalid =
              invalid instanceof EpicManagedError &&
              invalid.code === "external-launcher-required"
                ? invalid
                : error;
          else throw error;
        }
      }
      return {
        connectionId: owned.connection.connectionId,
        options,
        ...(!options.length
          ? {
              error:
                invalid instanceof EpicManagedError
                  ? invalid.code
                  : ("not-installable" as const),
            }
          : {}),
      };
    } catch (error) {
      return {
        options: [],
        error: epicManagedErrorCode(error),
      };
    }
  }

  protected async getOptionsWithSignal(
    objectId: string,
    signal: AbortSignal,
    deadline: number
  ): Promise<EpicGameInstallOptions> {
    if (signal.aborted) throw abortError(signal);
    this.assertPlatform("Windows");
    if (!isEpicObjectId(objectId))
      throw new EpicManagedError("invalid-artifact");
    this.pruneCache(this.optionsCache);
    const localContext = this.options.captureLocal?.();
    const context =
      localContext && this.options.current(localContext)
        ? localContext
        : await withEpicTiming("installation.connection", () =>
            waitWithSignal(this.options.capture(), signal)
          );
    if (!this.options.current(context) || signal.aborted)
      throw abortError(signal);
    const game = await withEpicTiming("installation.local-game", () =>
      waitWithSignal(this.options.getGame(objectId), signal)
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
    if (!this.options.current(context) || signal.aborted)
      throw new EpicManagedError("operation-cancelled");
    const key = this.optionsKey(context, objectId);
    let entry = this.optionsCache.get(key);
    const reused = !!entry;
    markEpicTiming("installation.options-cache", {
      cache: entry ? (entry.settled ? "hit" : "shared") : "miss",
    });
    if (!entry) {
      entry = this.createRequest(
        this.optionsCache,
        key,
        context,
        EPIC_INSTALL_OPTIONS_CACHE_MS,
        (requestSignal) =>
          this.loadOptions(objectId, requestSignal, deadline, context),
        (result) => !result.error && result.options.length > 0
      );
    }
    const result = await withEpicTiming("installation.options-wait", () =>
      this.waitForRequest(this.optionsCache, key, entry, signal)
    );
    if (!this.options.current(context) || signal.aborted)
      throw new EpicManagedError("operation-cancelled");
    if (result.error || !result.options.length) {
      if (this.optionsCache.get(key) === entry) this.optionsCache.delete(key);
      return result;
    }
    // Installation status may change while the preview is warm. Ownership is
    // confirmed again when the queued transfer actually starts.
    const owner: EpicLocalOwner = {
      environment: context.auth.environment,
      userId: context.auth.userId,
      epicAccountId: context.connection.epicAccountId,
    };
    const options = await Promise.all(
      result.options.map(async (option) => {
        if (!reused) return { ...option };
        const installed = await this.readInstalledForRepair(
          {
            ...context,
            owner,
            artifactId: option.artifactId,
            platform: option.platform,
          },
          objectId
        );
        const installedDlcs = installed
          ? await this.readInstalledDlcs(
              {
                ...context,
                owner,
                artifactId: option.artifactId,
                platform: option.platform,
              },
              installed.installPath
            )
          : new Map<string, string>();
        return {
          ...option,
          installed: !!installed,
          installedVersion: installed?.version ?? null,
          ...(option.dlcs
            ? {
                dlcs: option.dlcs.map((dlc) => ({
                  ...dlc,
                  installed: installedDlcs.has(dlc.artifactId),
                })),
              }
            : {}),
        };
      })
    );
    if (!this.options.current(context) || signal.aborted)
      throw new EpicManagedError("operation-cancelled");
    return { ...result, options };
  }

  async getOptions(
    objectId: string,
    signal?: AbortSignal
  ): Promise<EpicGameInstallOptions> {
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    const deadline = Date.now() + EPIC_INSTALL_OPTIONS_TIMEOUT_MS;
    const timer = setTimeout(
      () => controller.abort(new EpicManagedError("timeout")),
      EPIC_INSTALL_OPTIONS_TIMEOUT_MS
    );
    try {
      return await waitWithSignal(
        this.getOptionsWithSignal(objectId, controller.signal, deadline),
        controller.signal
      );
    } catch (error) {
      return { options: [], error: epicManagedErrorCode(error) };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }
}
