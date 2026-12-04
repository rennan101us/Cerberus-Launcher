import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { EpicInstallPlatform, StartEpicGameDownloadPayload } from "../../../../types/epic-managed.types";
import { isRecord } from "../auth-protocol.js";
import { withEpicTiming } from "../timing.js";
import { EPIC_INSTALL_OPTIONS_CACHE_MS, EPIC_INSTALL_OPTIONS_CACHE_MAX_ENTRIES, EPIC_DLC_INSPECTION_BUDGET_MS } from "../constants.js";
import { EpicManagedError } from "../legendary-managed-runtime.js";
import { EpicInstallationServiceLayer2 } from "./installation-layer-2";
import { abortError, waitWithSignal, epicManagedTarget, writeManagedJson, validateEpicMetadata, parseEpicInstallInfo, parseEpicSelectiveInstall } from "./installation-shared";
import type { EpicOwnedGame, EpicDlcScope, EpicPreparedInstallation } from "./installation-shared";

export class EpicInstallationServiceLayer3 extends EpicInstallationServiceLayer2 {
  async prepare(
    owned: EpicOwnedGame,
    artifactId: string,
    platform: EpicInstallPlatform,
    signal: AbortSignal,
    dlcScope: EpicDlcScope = {
      deadline: Date.now() + EPIC_DLC_INSPECTION_BUDGET_MS,
    }
  ): Promise<EpicPreparedInstallation> {
    const target = epicManagedTarget(owned, artifactId, platform);
    this.assertAlias(owned, target);
    this.prunePreparations();
    const key = this.preparationKey(
      owned,
      owned.game.objectId,
      artifactId,
      platform
    );
    const cached = this.preparations.get(key)?.prepared;
    const inspection = await withEpicTiming(
      "installation.info",
      () => this.runtime.inspect(target, owned.game.objectId, signal, cached),
      { command: "info" }
    );
    this.runtime.assertCurrent(target, signal);
    const selective = isRecord(inspection.info)
      ? parseEpicSelectiveInstall(inspection.info.sdl)
      : undefined;
    const prepared: EpicPreparedInstallation = {
      target,
      ...parseEpicInstallInfo(inspection.info, artifactId),
      metadata: validateEpicMetadata(
        inspection.metadata,
        target,
        owned.game.objectId
      ),
      manifest: inspection.manifest,
      preparationId: randomUUID(),
      ...(selective ? { selective } : {}),
    };
    const dlcs = await this.prepareDlcs(
      owned,
      target,
      signal,
      cached?.dlcs,
      dlcScope
    );
    if (dlcs.length) prepared.dlcs = dlcs;
    if ("needed" in dlcScope) {
      this.folderNameFromMetadata(prepared.metadata, target);
      return prepared;
    }
    if (
      cached &&
      cached.version === prepared.version &&
      cached.downloadSizeInBytes === prepared.downloadSizeInBytes &&
      cached.diskSizeInBytes === prepared.diskSizeInBytes &&
      cached.supportsCloudSaves === prepared.supportsCloudSaves &&
      JSON.stringify(cached.metadata) === JSON.stringify(prepared.metadata) &&
      JSON.stringify(cached.selective) === JSON.stringify(prepared.selective) &&
      JSON.stringify(
        cached.dlcs?.map(({ artifactId, version }) => [artifactId, version])
      ) ===
        JSON.stringify(
          prepared.dlcs?.map(({ artifactId, version }) => [artifactId, version])
        )
    )
      prepared.preparationId = cached.preparationId;
    else if (cached)
      this.optionsCache.delete(this.optionsKey(owned, owned.game.objectId));
    // Validate the eventual folder before advertising an installable choice.
    this.folderNameFromMetadata(prepared.metadata, target);
    this.preparations.delete(key);
    this.preparations.set(key, {
      owned,
      prepared,
      expiresAt: Date.now() + EPIC_INSTALL_OPTIONS_CACHE_MS,
    });
    while (this.preparations.size > EPIC_INSTALL_OPTIONS_CACHE_MAX_ENTRIES)
      this.preparations.delete(this.preparations.keys().next().value!);
    return prepared;
  }

  async resolvePreparation(
    payload: StartEpicGameDownloadPayload,
    signal: AbortSignal
  ) {
    if (signal.aborted) throw abortError(signal);
    this.assertPlatform(payload.platform);
    this.prunePreparations();
    const localContext = this.options.captureLocal?.();
    const receipt = [...this.preparations.values()].find(
      ({ owned, prepared }) =>
        owned.game.objectId === payload.epicObjectId &&
        owned.connection.connectionId === payload.connectionId &&
        prepared.target.artifactId === payload.artifactId &&
        prepared.target.platform === payload.platform &&
        (!payload.preparationId ||
          prepared.preparationId === payload.preparationId) &&
        (!localContext ||
          this.optionsKey(localContext, payload.epicObjectId) ===
            this.optionsKey(owned, payload.epicObjectId))
    );
    if (receipt) {
      const game = await waitWithSignal(
        this.options.getGame(payload.epicObjectId),
        signal
      );
      const { owned, prepared } = receipt;
      if (
        !game ||
        game.isDeleted ||
        game.shop !== "epic" ||
        game.objectId !== payload.epicObjectId ||
        !game.hasActiveEpicImport ||
        game.epicImportScope?.environment !== owned.auth.environment ||
        game.epicImportScope.userId !== owned.auth.userId ||
        game.epicImportScope.connectionId !== owned.connection.connectionId
      )
        throw new EpicManagedError("game-not-owned");
      this.runtime.assertCurrent(prepared.target, signal);
      return { owned: { ...owned, game }, prepared };
    }
    // Old renderers and expired previews perform one targeted preparation only.
    const owned = await this.capture(payload.epicObjectId, signal);
    if (owned.connection.connectionId !== payload.connectionId)
      throw new EpicManagedError("stale-connection");
    const prepared = await this.prepare(
      owned,
      payload.artifactId,
      payload.platform,
      signal
    );
    return { owned, prepared };
  }

  async persistPreparation(
    prepared: EpicPreparedInstallation,
    objectId: string,
    signal: AbortSignal
  ) {
    const metadata = validateEpicMetadata(
      prepared.metadata,
      prepared.target,
      objectId
    );
    await this.runtime.serializeWorkspace(
      prepared.target,
      async (directory) => {
        this.runtime.assertCurrent(prepared.target, signal);
        const metadataDirectory = path.join(directory, "metadata");
        await fs.mkdir(metadataDirectory, { recursive: true, mode: 0o700 });
        this.runtime.assertCurrent(prepared.target, signal);
        await writeManagedJson(
          path.join(metadataDirectory, `${prepared.target.artifactId}.json`),
          metadata
        );
      },
      signal
    );
  }

  invalidateOptions(objectId: string) {
    const context = this.options.captureLocal?.();
    if (!context) return;
    const key = this.optionsKey(context, objectId);
    if (this.optionsCache.get(key)?.settled) this.optionsCache.delete(key);
  }
}
