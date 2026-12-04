import path from "node:path";
import { app } from "electron";
import { Wine } from "../../wine";
import { getEpicLinuxPrefixGeneration, resolveEpicLinuxPrefixPath } from "../linux-runtime";
import { resolveLinuxEpicSavePath } from "../cloud-save-linux-path.js";
import type { EpicManagedTarget } from "../legendary-managed-runtime";
import { epicOwnerMatches, epicManagedErrorCode } from "../legendary-managed-runtime";
import { EpicSaveFailure, parseEpicSaveMetadata, resolveEpicSavePath } from "../cloud-save-protocol.js";
import { EpicCloudSaveServiceLayer1 } from "./cloud-saves-layer-1";
import type { EpicSaveSession } from "./cloud-saves-shared";

export class EpicCloudSaveServiceLayer2 extends EpicCloudSaveServiceLayer1 {
  protected async captureCurrent(
    objectId: string,
    signal: AbortSignal,
    generation: number,
    winePrefixPath?: string | null,
    localOnly = false
  ): Promise<EpicSaveSession> {
    const assertCaptureCurrent = () => {
      if (signal.aborted || generation !== this.generation)
        throw new EpicSaveFailure("operation-cancelled");
    };
    assertCaptureCurrent();
    const owned = localOnly
      ? await this.dependencies.installation.captureLocal(objectId, signal)
      : await this.dependencies.installation.capture(objectId, signal);
    assertCaptureCurrent();
    const installation = owned.game.epicInstallation;
    if (!installation || !epicOwnerMatches(installation.owner, owned.owner))
      throw new EpicSaveFailure("installation-missing");
    const target: EpicManagedTarget = {
      auth: owned.auth,
      connection: owned.connection,
      owner: owned.owner,
      artifactId: installation.artifactId,
      platform: installation.platform,
      ...(localOnly ? { localOnly: true } : {}),
    };
    this.dependencies.installation.assertPlatform(target.platform);
    return this.dependencies.runtime.serializeWorkspace(
      target,
      async (workspace) => {
        assertCaptureCurrent();
        const installed = await this.dependencies.installation.readInstalled(
          target,
          objectId
        );
        if (!installed) throw new EpicSaveFailure("installation-missing");
        const metadata = parseEpicSaveMetadata(
          await this.dependencies.installation.metadata(target),
          installation.platform
        );
        let effectivePrefix: string | undefined;
        let prefixGeneration: string | null | undefined;
        if (process.platform === "linux") {
          effectivePrefix = await resolveEpicLinuxPrefixPath(
            owned.game,
            owned.owner,
            installation.artifactId
          );
          if (
            winePrefixPath &&
            (await Wine.resolvePrefixPath(winePrefixPath)) !== effectivePrefix
          )
            throw new EpicSaveFailure("compatibility-prefix-invalid");
          prefixGeneration =
            await getEpicLinuxPrefixGeneration(effectivePrefix);
        }
        const variables = await this.variables(
          owned,
          installed,
          effectivePrefix
        );
        const interruptedTransfer =
          typeof installed.save_path === "string" &&
          /^save-transfer-[^\\/]+(?:[\\/]|$)/.test(
            path.relative(workspace, installed.save_path)
          );
        const configured =
          installation.savePath ??
          (interruptedTransfer ? undefined : installed.save_path);
        const automatic = resolveEpicSavePath(
          metadata.folder?.replace(/\\/g, "/") ?? null,
          variables
        );
        let source = installation.savePathSource;
        let resolved =
          source === "automatic" || !configured
            ? automatic
            : resolveEpicSavePath(configured, variables);
        let clearAnchor = false;
        let needsPathChoice = false;
        if (process.platform === "linux") {
          if (!prefixGeneration || !variables["{userprofile}"]) resolved = null;
          else {
            const automaticPath = automatic
              ? await resolveLinuxEpicSavePath(automatic)
              : null;
            const configuredPath = resolved
              ? await Wine.resolvePrefixPath(resolved)
              : null;
            if (!source && (!configured || configuredPath === automaticPath))
              source = "automatic";
            const changedGeneration =
              installation.savePathPrefixGeneration !== prefixGeneration;
            // A legacy absolute path has no proven provenance. It may belong to an
            // older prefix even when no generation was ever recorded.
            needsPathChoice =
              !source &&
              Boolean(configured) &&
              configuredPath !== automaticPath;
            clearAnchor =
              changedGeneration ||
              (source === "automatic" &&
                installation.savePath !== automaticPath);
            if (needsPathChoice) resolved = null;
            else
              resolved =
                source === "automatic" ? automaticPath : configuredPath;
          }
        }
        const home = path.resolve(app.getPath("home"));
        const savePath =
          resolved && path.resolve(resolved) !== home ? resolved : null;
        const session: EpicSaveSession = {
          objectId,
          target,
          installed,
          metadata,
          savePath,
          automaticSync:
            installation.automaticSaveSync !== false && !!metadata.folder,
          generation,
          ...(effectivePrefix
            ? { winePrefixPath: effectivePrefix, prefixGeneration }
            : {}),
          ...(source ? { savePathSource: source } : {}),
        };
        this.assertCurrent(session, signal);
        if (
          process.platform === "linux" &&
          prefixGeneration &&
          (clearAnchor ||
            source !== installation.savePathSource ||
            (!needsPathChoice &&
              installation.savePathPrefixGeneration !== prefixGeneration))
        ) {
          await this.persist(
            session,
            {
              ...(source ? { savePathSource: source } : {}),
              ...(!needsPathChoice
                ? { savePathPrefixGeneration: prefixGeneration }
                : {}),
              ...(source === "automatic" ? { savePath } : {}),
              ...(clearAnchor ? { saveAnchor: undefined } : {}),
            },
            signal
          );
          this.assertCurrent(session, signal);
          this.states.delete(objectId);
        }
        if (interruptedTransfer) {
          // An unresolved Linux prefix or legacy path still requires an explicit choice.
          if (process.platform !== "linux" || savePath !== null)
            await this.persist(session, { savePath }, signal);
          this.assertCurrent(session, signal);
          await this.restoreRealSavePath(
            session,
            path.join(workspace, "installed.json")
          );
          installed.save_path = savePath;
        }
        this.assertCurrent(session, signal);
        return session;
      },
      signal
    );
  }

  capture(
    objectId: string,
    signal: AbortSignal,
    winePrefixPath?: string | null,
    localOnly = false
  ): Promise<EpicSaveSession> {
    const generation = this.generation;
    const controller = new AbortController();
    const cancel = () => controller.abort(signal.reason);
    signal.addEventListener("abort", cancel, { once: true });
    if (signal.aborted) cancel();
    this.controllers.add(controller);
    const promise = this.captureCurrent(
      objectId,
      controller.signal,
      generation,
      winePrefixPath,
      localOnly
    );
    this.captures.add(promise);
    void promise
      .finally(() => {
        this.captures.delete(promise);
        this.controllers.delete(controller);
        signal.removeEventListener("abort", cancel);
      })
      .catch(() => undefined);
    return promise;
  }

  protected errorCode(
    error: unknown
  ): import("../../../../types/epic-managed.types").EpicSaveError {
    if (error instanceof EpicSaveFailure) return error.code;
    const code = epicManagedErrorCode(error);
    return code === "process-failed" ? "save-sync-failed" : code;
  }
}
