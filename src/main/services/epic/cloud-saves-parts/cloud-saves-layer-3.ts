import path from "node:path";
import type { EpicCloudSaveState, EpicCloudSaveSettings } from "@types";
import { gamesSublevel, levelKeys } from "@main/level";
import { withEpicLinuxPrefixMutation } from "../linux-runtime";
import { EPIC_SAVE_SYNC_TIMEOUT_MS } from "../constants.js";
import { assertEpicSaveCommandSucceeded, EpicSaveFailure, resolveEpicSavePath, type EpicRemoteSaveManifest } from "../cloud-save-protocol.js";
import { getEpicSaveSnapshotModifiedAt, type EpicSaveSnapshot } from "../cloud-save-files.js";
import { EpicCloudSaveServiceLayer2 } from "./cloud-saves-layer-2";
import { withSaveFileGate } from "./cloud-saves-shared";
import type { EpicSaveSession } from "./cloud-saves-shared";

export class EpicCloudSaveServiceLayer3 extends EpicCloudSaveServiceLayer2 {
  async getState(objectId: string): Promise<EpicCloudSaveState> {
    const retained = this.states.get(objectId);
    if (retained && process.platform !== "linux") return retained;
    const generation = this.generation;
    const controller = new AbortController();
    try {
      const session = await this.capture(
        objectId,
        controller.signal,
        undefined,
        process.platform === "linux" && Boolean(retained)
      );
      const game = await gamesSublevel.get(levelKeys.game("epic", objectId));
      const error = !session.metadata.folder
        ? "saves-unsupported"
        : !session.savePath
          ? "save-path-required"
          : undefined;
      const currentState = this.states.get(objectId);
      if (!error && currentState && currentState.savePath === session.savePath)
        return this.publish(session, {
          ...currentState,
          automaticSync: session.automaticSync,
        });
      return this.publish(session, {
        status: error
          ? "unavailable"
          : game?.epicInstallation?.pendingSaveUpload
            ? "pending-upload"
            : "idle",
        pendingUpload: game?.epicInstallation?.pendingSaveUpload === true,
        remoteManifest:
          game?.epicInstallation?.saveAnchor?.remoteManifest ?? null,
        remoteModifiedAt:
          game?.epicInstallation?.saveAnchor?.remoteModifiedAt ?? null,
        error,
      });
    } catch (error) {
      if (generation !== this.generation) controller.abort();
      // A previously verified installed game can advertise its offline capability
      // without performing a remote save operation or trusting a new identity.
      try {
        const local = await this.capture(
          objectId,
          controller.signal,
          undefined,
          true
        );
        const game = await gamesSublevel.get(levelKeys.game("epic", objectId));
        return this.publish(local, {
          status: "unavailable",
          pendingUpload: game?.epicInstallation?.pendingSaveUpload === true,
          remoteManifest:
            game?.epicInstallation?.saveAnchor?.remoteManifest ?? null,
          remoteModifiedAt:
            game?.epicInstallation?.saveAnchor?.remoteModifiedAt ?? null,
          error: this.errorCode(error),
        });
      } catch {
        return {
          epicObjectId: objectId,
          status: "unavailable",
          supportsCloudSaves: false,
          automaticSync: false,
          savePath: null,
          pendingUpload: false,
          remoteManifest: null,
          error: this.errorCode(error),
        };
      }
    }
  }

  async setSettings(objectId: string, settings: EpicCloudSaveSettings) {
    const controller = new AbortController();
    const session = await this.capture(
      objectId,
      controller.signal,
      undefined,
      true
    );
    await this.assertStopped(session);
    if (
      this.operations.has(objectId) ||
      this.postExits.has(objectId) ||
      this.launching.has(objectId)
    )
      throw new EpicSaveFailure("save-operation-active");
    if (
      settings.savePath !== undefined &&
      settings.savePath !== null &&
      !resolveEpicSavePath(settings.savePath, {})
    )
      throw new EpicSaveFailure("invalid-path");
    const saveSettings = () =>
      this.persist(session, {
        automaticSaveSync: settings.automaticSync,
        ...(settings.savePath !== undefined
          ? {
              savePath: settings.savePath,
              savePathSource:
                settings.savePath === null ? "automatic" : "custom",
              savePathPrefixGeneration: session.prefixGeneration ?? undefined,
              saveAnchor: undefined,
            }
          : {}),
      });
    await withSaveFileGate(() =>
      session.winePrefixPath
        ? withEpicLinuxPrefixMutation(
            session.winePrefixPath,
            saveSettings,
            session.linuxPrefixLeaseId
          )
        : saveSettings()
    );
    this.states.delete(objectId);
    // Settings may change from Hydra's cloud save toggle; refresh open views.
    void this.getState(objectId)
      .then((state) => this.dependencies.emit(state))
      .catch(() => undefined);
    return { ok: true as const };
  }

  protected async listRemote(session: EpicSaveSession, signal: AbortSignal) {
    const manifest = await this.dependencies.source.latest(
      session.target,
      signal
    );
    this.assertCurrent(session, signal);
    this.publish(session, {
      remoteManifest: manifest?.name ?? null,
      remoteModifiedAt: manifest?.lastModified ?? null,
    });
    return manifest;
  }

  protected async transfer(
    session: EpicSaveSession,
    signal: AbortSignal,
    directory: string,
    direction: "upload" | "download"
  ) {
    const workspace = this.dependencies.runtime.workspace(session.target);
    const installedFile = path.join(workspace, "installed.json");
    // This durable path survives a crash before the CLI's staging path is restored.
    await this.persist(session, { savePath: session.savePath });
    try {
      const result = await this.dependencies.runtime.runRawUnlocked(
        session.target,
        [
          "-y",
          "sync-saves",
          session.target.artifactId,
          direction === "upload" ? "--skip-download" : "--skip-upload",
          direction === "upload" ? "--force-upload" : "--force-download",
          "--save-path",
          directory,
        ],
        { signal, timeout: EPIC_SAVE_SYNC_TIMEOUT_MS }
      );
      assertEpicSaveCommandSucceeded(result, direction);
      this.assertCurrent(session, signal);
    } finally {
      // The CLI persists --save-path. Never leave a staging directory as the real save folder.
      await this.restoreRealSavePath(session, installedFile);
    }
  }

  protected async commitAnchor(
    session: EpicSaveSession,
    snapshot: EpicSaveSnapshot,
    remote: EpicRemoteSaveManifest | null
  ) {
    await this.assertPrefixCurrent(session);
    await this.persist(session, {
      savePath: session.savePath,
      ...(session.savePathSource
        ? { savePathSource: session.savePathSource }
        : {}),
      ...(session.prefixGeneration
        ? { savePathPrefixGeneration: session.prefixGeneration }
        : {}),
      saveAnchor: {
        remoteManifest: remote?.name ?? null,
        remoteModifiedAt: remote?.lastModified ?? null,
        localDigest: snapshot.digest,
      },
      pendingSaveUpload: false,
    });
    return this.publish(session, {
      status: "up-to-date",
      localModifiedAt: getEpicSaveSnapshotModifiedAt(snapshot),
      phase: undefined,
      pendingUpload: false,
      remoteManifest: remote?.name ?? null,
      remoteModifiedAt: remote?.lastModified ?? null,
      error: undefined,
    });
  }
}
