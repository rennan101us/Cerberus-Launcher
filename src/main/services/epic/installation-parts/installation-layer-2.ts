import type { EpicInstallPlatform } from "../../../../types/epic-managed.types";
import type { EpicSnapshotDlc } from "../../../../types/epic-integration.types";
import type { EpicSyncContext } from "../sync-orchestrator";
import { isRecord } from "../auth-protocol.js";
import { isEpicObjectId } from "../library-normalizer.js";
import { withEpicTiming } from "../timing.js";
import { EpicManagedError, type EpicManagedTarget } from "../legendary-managed-runtime.js";
import { EpicInstallationServiceLayer1 } from "./installation-layer-1";
import { abortError, isSafeEpicArtifact, epicManagedTarget, validateEpicDlcMetadata, parseEpicDlcInstallInfo } from "./installation-shared";
import type { EpicOwnedGame, EpicDlcScope, EpicPreparedDlc } from "./installation-shared";

export class EpicInstallationServiceLayer2 extends EpicInstallationServiceLayer1 {
  protected preparationKey(
    context: EpicSyncContext,
    objectId: string,
    artifactId: string,
    platform: EpicInstallPlatform
  ) {
    return JSON.stringify([
      this.optionsKey(context, objectId),
      artifactId,
      platform,
    ]);
  }

  protected prunePreparations() {
    for (const [key, receipt] of this.preparations)
      if (
        receipt.expiresAt <= Date.now() ||
        !this.options.current(receipt.owned)
      )
        this.preparations.delete(key);
  }

  protected async prepareDlc(
    owned: EpicOwnedGame,
    base: EpicManagedTarget,
    dlc: EpicSnapshotDlc,
    signal: AbortSignal,
    cached?: EpicPreparedDlc[],
    required = false
  ): Promise<EpicPreparedDlc | null> {
    if (signal.aborted) throw abortError(signal);
    const target = epicManagedTarget(owned, dlc.artifactId, base.platform);
    const objectId = `${dlc.namespace}:${dlc.catalogItemId}`;
    if (
      !isSafeEpicArtifact(dlc.artifactId) ||
      !isEpicObjectId(objectId) ||
      owned.artifactIds.includes(dlc.artifactId)
    )
      return null;
    try {
      const inspection = await withEpicTiming(
        "installation.dlc-info",
        () =>
          this.runtime.inspect(
            target,
            objectId,
            signal,
            cached?.find((item) => item.artifactId === dlc.artifactId),
            { target: base, objectId: owned.game.objectId }
          ),
        { command: "info" }
      );
      this.runtime.assertCurrent(target, signal);
      return {
        target,
        objectId,
        artifactId: dlc.artifactId,
        name: dlc.name,
        ...parseEpicDlcInstallInfo(inspection.info, dlc.artifactId),
        metadata: validateEpicDlcMetadata(inspection.metadata, target, dlc, {
          artifactId: base.artifactId,
          objectId: owned.game.objectId,
        }),
        manifest: inspection.manifest,
      };
    } catch (error) {
      if (
        required ||
        signal.aborted ||
        (error instanceof EpicManagedError &&
          ["operation-cancelled", "stale-connection"].includes(error.code))
      )
        throw error;
      return null;
    }
  }

  protected async prepareDlcs(
    owned: EpicOwnedGame,
    base: EpicManagedTarget,
    signal: AbortSignal,
    cached: EpicPreparedDlc[] | undefined,
    dlcScope: EpicDlcScope
  ): Promise<EpicPreparedDlc[]> {
    if (signal.aborted) throw abortError(signal);
    if ("needed" in dlcScope) {
      const owns = new Set(owned.dlcs.map((dlc) => dlc.artifactId));
      if ([...dlcScope.required].some((artifactId) => !owns.has(artifactId)))
        throw new EpicManagedError("not-installable");
      const prepared: EpicPreparedDlc[] = [];
      for (const dlc of owned.dlcs) {
        if (!dlcScope.needed.has(dlc.artifactId)) continue;
        const item = await this.prepareDlc(
          owned,
          base,
          dlc,
          signal,
          cached,
          dlcScope.required.has(dlc.artifactId)
        );
        if (item) prepared.push(item);
      }
      return prepared;
    }
    const budget = new AbortController();
    const stop = () => budget.abort(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
    const timer = setTimeout(
      () => budget.abort(new EpicManagedError("timeout")),
      Math.max(0, dlcScope.deadline - Date.now())
    );
    const prepared: EpicPreparedDlc[] = [];
    try {
      for (const dlc of owned.dlcs) {
        let item: EpicPreparedDlc | null;
        try {
          item = await this.prepareDlc(owned, base, dlc, budget.signal, cached);
        } catch (error) {
          if (!signal.aborted && budget.signal.aborted) break;
          throw error;
        }
        if (item) prepared.push(item);
      }
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
    return prepared;
  }

  folderNameFromMetadata(
    entry: Record<string, unknown>,
    target: EpicManagedTarget
  ) {
    const metadata = entry.metadata as Record<string, unknown>;
    const attributes = isRecord(metadata.customAttributes)
      ? metadata.customAttributes
      : {};
    const folder = isRecord(attributes.FolderName)
      ? attributes.FolderName.value
      : target.artifactId;
    if (
      typeof folder !== "string" ||
      !folder ||
      folder.length > 255 ||
      /[<>:"/\\|?*]/.test(folder) ||
      [...folder].some((character) => character.charCodeAt(0) <= 0x1f) ||
      /[. ]$/.test(folder) ||
      folder === "." ||
      folder === ".." ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(folder)
    )
      throw new EpicManagedError("invalid-path");
    return folder;
  }
}
