import fs from "node:fs/promises";
import path from "node:path";
import type { EpicCloudSaveState } from "@types";
import { gamesSublevel, levelKeys } from "@main/level";
import { withEpicLinuxPrefixMutation } from "../linux-runtime";
import { decideEpicSaveSync, EpicSaveFailure, sameEpicRemoteSaveManifest } from "../cloud-save-protocol.js";
import { applyEpicSaveSnapshot, copyEpicSaveSnapshot, inspectEpicSaveFiles, getEpicSaveSnapshotModifiedAt, EpicSaveRollbackFailure } from "../cloud-save-files.js";
import { EpicCloudSaveServiceLayer4 } from "./cloud-saves-layer-4";
import { withSaveFileGate } from "./cloud-saves-shared";
import type { EpicSaveSession, EpicPostExitTask } from "./cloud-saves-shared";

export class EpicCloudSaveServiceLayer5 extends EpicCloudSaveServiceLayer4 {
  protected async synchronize(
    session: EpicSaveSession,
    signal: AbortSignal,
    choice?: {
      remoteManifest: string | null;
      remoteModifiedAt: string | null;
      value: "local" | "remote";
    },
    postExit?: EpicPostExitTask
  ): Promise<EpicCloudSaveState> {
    if (!session.metadata.folder)
      return this.publish(session, {
        status: "unavailable",
        error: "saves-unsupported",
      });
    if (!session.savePath)
      return this.publish(session, {
        status: "unavailable",
        error: "save-path-required",
      });
    await this.assertStopped(session);
    return withSaveFileGate(() => {
      const synchronizeFiles = () =>
        this.dependencies.runtime.serializeWorkspace(
          session.target,
          async (workspace) => {
            await this.assertStopped(session);
            this.publish(session, {
              status: "syncing",
              phase: "checking",
              error: undefined,
              localModifiedAt: null,
              remoteModifiedAt: null,
            });
            const before = await inspectEpicSaveFiles(
              session.savePath!,
              session.metadata,
              signal
            );
            this.assertCurrent(session, signal);
            this.publish(session, {
              localModifiedAt: getEpicSaveSnapshotModifiedAt(before),
            });
            // Reopening can cancel inspection until the first cloud command starts.
            // Once a command is requested, its captured task must finish before launch.
            if (postExit) postExit.commandStarted = true;
            const remote = await this.listRemote(session, signal);
            const game = await gamesSublevel.get(
              levelKeys.game("epic", session.objectId)
            );
            this.assertCurrent(session, signal);
            if (
              choice &&
              (choice.remoteManifest !== (remote?.name ?? null) ||
                choice.remoteModifiedAt !== (remote?.lastModified ?? null))
            )
              return this.publish(session, {
                status: "conflict",
                phase: undefined,
                remoteManifest: remote?.name ?? null,
                error: "save-conflict",
              });
            const action = choice
              ? choice.value === "local"
                ? "upload"
                : "download"
              : decideEpicSaveSync(
                  game?.epicInstallation?.saveAnchor,
                  before.digest,
                  before.files.length,
                  remote,
                  game?.epicInstallation?.pendingSaveUpload === true
                );
            if (action === "conflict") {
              if (
                remote &&
                before.files.length &&
                (await this.remoteMatchesLocal(
                  session,
                  signal,
                  workspace,
                  remote,
                  before.digest
                ))
              )
                return this.commitAnchor(session, before, remote);
              return this.publish(session, {
                status: "conflict",
                phase: undefined,
                remoteManifest: remote?.name ?? null,
                error: "save-conflict",
              });
            }
            if (action === "same")
              return this.commitAnchor(session, before, remote);
            const temporary = await fs.mkdtemp(
              path.join(workspace, "save-transfer-")
            );
            let preserveRecovery = false;
            try {
              const staging = path.join(temporary, "staging");
              await fs.mkdir(staging, { mode: 0o700 });
              if (action === "download") {
                if (!remote)
                  return this.publish(session, {
                    status: "conflict",
                    phase: undefined,
                    remoteManifest: null,
                    error: "save-conflict",
                  });
                this.publish(session, { phase: "downloading" });
                await this.transfer(session, signal, staging, "download");
                if (
                  !sameEpicRemoteSaveManifest(
                    await this.listRemote(session, signal),
                    remote
                  )
                )
                  throw new EpicSaveFailure("save-conflict");
                await this.assertStopped(session);
                this.publish(session, { phase: "restoring" });
                await this.persist(session, { pendingSaveUpload: true });
                const restored = await applyEpicSaveSnapshot(
                  staging,
                  session.savePath!,
                  path.join(temporary, "backup"),
                  session.metadata,
                  before.digest,
                  () => this.assertCurrent(session, signal)
                );
                return this.commitAnchor(session, restored, remote);
              }
              // An upload always starts from a stable protected copy, never from live save files.
              await this.persist(session, { pendingSaveUpload: true });
              await copyEpicSaveSnapshot(session.savePath!, staging, before);
              const stable = await inspectEpicSaveFiles(
                staging,
                session.metadata,
                signal
              );
              if (
                stable.digest !== before.digest ||
                (
                  await inspectEpicSaveFiles(
                    session.savePath!,
                    session.metadata,
                    signal
                  )
                ).digest !== before.digest
              )
                throw new EpicSaveFailure("save-operation-active");
              if (!stable.files.length)
                throw new EpicSaveFailure("save-verification-failed");
              if (
                !sameEpicRemoteSaveManifest(
                  await this.listRemote(session, signal),
                  remote
                )
              )
                throw new EpicSaveFailure("save-conflict");
              await this.assertStopped(session);
              this.publish(session, {
                phase: "uploading",
                pendingUpload: true,
              });
              await this.transfer(session, signal, staging, "upload");
              const uploadedManifest = await this.listRemote(session, signal);
              if (!uploadedManifest)
                throw new EpicSaveFailure("save-verification-failed");
              this.publish(session, { phase: "verifying" });
              const verification = path.join(temporary, "verification");
              await fs.mkdir(verification);
              await this.transfer(session, signal, verification, "download");
              const readback = await inspectEpicSaveFiles(
                verification,
                session.metadata,
                signal
              );
              if (
                readback.digest !== stable.digest ||
                !sameEpicRemoteSaveManifest(
                  await this.listRemote(session, signal),
                  uploadedManifest
                )
              )
                throw new EpicSaveFailure("save-verification-failed");
              // The anchor records what was uploaded, so an external local edit remains detectable.
              return this.commitAnchor(session, stable, uploadedManifest);
            } catch (error) {
              preserveRecovery = error instanceof EpicSaveRollbackFailure;
              throw error;
            } finally {
              if (!preserveRecovery)
                await fs.rm(temporary, { recursive: true, force: true });
            }
          },
          signal
        );
      return session.winePrefixPath
        ? withEpicLinuxPrefixMutation(
            session.winePrefixPath,
            synchronizeFiles,
            session.linuxPrefixLeaseId
          )
        : synchronizeFiles();
    });
  }
}
