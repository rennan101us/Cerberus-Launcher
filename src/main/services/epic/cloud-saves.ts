import { setTimeout as delay } from "node:timers/promises";
import type { ResolveEpicCloudSaveConflictPayload } from "@types";
import { gamesSublevel, levelKeys } from "@main/level";
import { EPIC_SAVE_SYNC_TIMEOUT_MS, EPIC_SAVE_STABILITY_DELAY_MS, EPIC_SAVE_STABILITY_ATTEMPTS } from "./constants.js";
import { EpicSaveFailure } from "./cloud-save-protocol.js";
import { inspectEpicSaveFiles } from "./cloud-save-files.js";
import { EpicCloudSaveServiceLayer5 } from "./cloud-saves-parts/cloud-saves-layer-5";
import { saveOperationContext, withSaveFileGate } from "./cloud-saves-parts/cloud-saves-shared";
import type { EpicCloudSaveDependencies, EpicSaveSession, EpicPostExitTask } from "./cloud-saves-parts/cloud-saves-shared";
export * from "./cloud-saves-parts/cloud-saves-shared";

export class EpicCloudSaveService extends EpicCloudSaveServiceLayer5 {
  protected operation(
    session: EpicSaveSession,
    choice?: {
      remoteManifest: string | null;
      remoteModifiedAt: string | null;
      value: "local" | "remote";
    },
    postExit?: EpicPostExitTask
  ) {
    if (
      this.launching.has(session.objectId) &&
      !saveOperationContext.getStore()
    )
      throw new EpicSaveFailure("save-operation-active");
    const existing = this.operations.get(session.objectId);
    if (existing !== undefined) return existing;
    const controller = new AbortController();
    const cancelPostExit = () => controller.abort();
    postExit?.controller.signal.addEventListener("abort", cancelPostExit, {
      once: true,
    });
    if (postExit?.controller.signal.aborted) cancelPostExit();
    const timeout = setTimeout(
      () => controller.abort(),
      EPIC_SAVE_SYNC_TIMEOUT_MS
    );
    this.controllers.add(controller);
    const promise = this.synchronize(
      session,
      controller.signal,
      choice,
      postExit
    )
      .catch(async (error: unknown) => {
        this.assertCurrent(session);
        const game = await gamesSublevel.get(
          levelKeys.game("epic", session.objectId)
        );
        return this.publish(session, {
          status:
            error instanceof EpicSaveFailure && error.code === "save-conflict"
              ? "conflict"
              : game?.epicInstallation?.pendingSaveUpload
                ? "pending-upload"
                : "unavailable",
          phase: undefined,
          pendingUpload: game?.epicInstallation?.pendingSaveUpload === true,
          error:
            postExit?.controller.signal.aborted && !postExit.commandStarted
              ? undefined
              : this.errorCode(error),
        });
      })
      .finally(() => {
        clearTimeout(timeout);
        this.controllers.delete(controller);
        postExit?.controller.signal.removeEventListener(
          "abort",
          cancelPostExit
        );
        if (this.operations.get(session.objectId) === promise)
          this.operations.delete(session.objectId);
      });
    this.operations.set(session.objectId, promise);
    return promise;
  }

  async sync(objectId: string) {
    await this.postExits.get(objectId)?.promise;
    return this.operation(
      await this.capture(objectId, new AbortController().signal)
    );
  }

  async resolveConflict(payload: ResolveEpicCloudSaveConflictPayload) {
    const session = await this.capture(
      payload.epicObjectId,
      new AbortController().signal
    );
    if (this.states.get(payload.epicObjectId)?.status !== "conflict")
      throw new EpicSaveFailure("save-conflict");
    return this.operation(session, {
      remoteManifest: payload.expectedRemoteManifest,
      remoteModifiedAt: payload.expectedRemoteModifiedAt,
      value: payload.choice,
    });
  }

  async beforeLaunch(session: EpicSaveSession, localOnce = false) {
    this.assertCurrent(session);
    if (!session.metadata.folder || !session.automaticSync) return;
    if (localOnce) {
      await this.persist(session, { pendingSaveUpload: true });
      this.publish(session, { status: "pending-upload", pendingUpload: true });
      session.automaticSync = false;
      return;
    }
    const state = await this.operation(session);
    if (state.status !== "up-to-date")
      throw new EpicSaveFailure(state.error ?? "save-sync-failed");
  }

  async runLaunchGate<T>(objectId: string, task: () => Promise<T>): Promise<T> {
    for (;;) {
      const postExit = this.postExits.get(objectId);
      if (postExit && !postExit.commandStarted) postExit.controller.abort();
      await postExit?.promise;
      await this.operations.get(objectId);
      const result = await withSaveFileGate(async () => {
        // An operation can start while this launch waits for another provider.
        // Release the file gate before waiting for it, then acquire again.
        if (this.postExits.has(objectId) || this.operations.has(objectId))
          return { retry: true } as const;
        this.launching.add(objectId);
        try {
          return { retry: false, value: await task() } as const;
        } finally {
          this.launching.delete(objectId);
        }
      });
      if (!result.retry) return result.value;
    }
  }

  async markSessionStarted(session: EpicSaveSession) {
    this.assertCurrent(session);
    await this.assertPrefixCurrent(session);
    if (session.metadata.folder && session.automaticSync)
      await this.persist(session, { pendingSaveUpload: true });
    this.assertCurrent(session);
    this.sessions.set(session.objectId, session);
  }

  endSession(session: EpicSaveSession) {
    if (this.sessions.get(session.objectId) === session)
      this.sessions.delete(session.objectId);
  }

  protected async afterCloseStable(
    session: EpicSaveSession,
    task: EpicPostExitTask
  ) {
    const signal = task.controller.signal;
    this.assertCurrent(session, signal);
    await this.assertPrefixCurrent(session);
    if (!session.metadata.folder || !session.automaticSync) return;
    if (session.savePath) {
      let previous = await inspectEpicSaveFiles(
        session.savePath,
        session.metadata,
        signal
      );
      let stable = false;
      for (let attempt = 0; attempt < EPIC_SAVE_STABILITY_ATTEMPTS; attempt++) {
        await delay(EPIC_SAVE_STABILITY_DELAY_MS, undefined, { signal });
        this.assertCurrent(session, signal);
        const next = await inspectEpicSaveFiles(
          session.savePath,
          session.metadata,
          signal
        );
        if (next.digest === previous.digest) {
          stable = true;
          break;
        }
        previous = next;
      }
      if (!stable) {
        await this.persist(session, { pendingSaveUpload: true });
        return this.publish(session, {
          status: "pending-upload",
          pendingUpload: true,
          error: "save-operation-active",
        });
      }
    }
    this.assertCurrent(session, signal);
    return this.operation(session, undefined, task);
  }

  afterClose(session: EpicSaveSession) {
    this.endSession(session);
    const existing = this.postExits.get(session.objectId);
    if (existing) return existing.promise;
    const task: EpicPostExitTask = {
      session,
      controller: new AbortController(),
      commandStarted: false,
      promise: Promise.resolve(undefined),
    };
    const promise = this.afterCloseStable(session, task)
      .catch(async (error: unknown) => {
        // A stale captured session cannot publish into the replacement account.
        this.assertCurrent(session);
        await this.persist(session, { pendingSaveUpload: true });
        return this.publish(session, {
          status: "pending-upload",
          phase: undefined,
          pendingUpload: true,
          error:
            task.controller.signal.aborted && !task.commandStarted
              ? undefined
              : this.errorCode(error),
        });
      })
      .finally(() => {
        if (this.postExits.get(session.objectId) === task)
          this.postExits.delete(session.objectId);
      });
    task.promise = promise;
    this.postExits.set(session.objectId, task);
    return promise;
  }

  async invalidate() {
    this.generation++;
    for (const controller of this.controllers) controller.abort();
    for (const task of this.postExits.values()) task.controller.abort();
    await Promise.allSettled([
      ...this.captures,
      ...this.operations.values(),
      ...[...this.postExits.values()].map((task) => task.promise),
    ]);
    this.states.clear();
    this.sessions.clear();
    this.launching.clear();
  }
}

let service: EpicCloudSaveService | null = null;

export const getEpicCloudSaveService = () => {
  if (!service) throw new EpicSaveFailure("legendary-unavailable");
  return service;
};

export const configureEpicCloudSaves = (
  dependencies: EpicCloudSaveDependencies
) => (service = new EpicCloudSaveService(dependencies));
