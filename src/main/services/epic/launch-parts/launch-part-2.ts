import fs from "node:fs/promises";
import path from "node:path";
import type { Game } from "@types";
import { levelKeys } from "@main/level";
import type { EpicSaveSession } from "../cloud-saves";
import { getEpicCloudSaveService } from "../cloud-saves";
import { EpicSaveFailure } from "../cloud-save-protocol.js";
import { parseEpicLaunchParameters, type EpicLaunchParameters } from "../launch-protocol.js";
import { isPathInside } from "../session-attribution.js";
import type { UmuProcessHandle } from "../../umu-supervised-process";
import { prepareEpicOwnershipToken } from "../ownership-token.js";
import { resolveEpicWindowsPath } from "../windows-path.js";
import type { UmuStatusListener } from "../../umu-launch-monitor";
import { prepareManagedEpicLaunch, dependencies, managedSessions, finishClosedManagedEpicSession, preparedResources, releaseResources } from "./launch-part-1";
import { recordManagedEpicProcess } from "./launch-part-3";
import type { LaunchResources } from "./launch-part-1";

export async function prepareLaunch(
  game: Game,
  actualExecutable: string,
  options: NonNullable<Parameters<typeof prepareManagedEpicLaunch>[2]>,
  controller: AbortController
) {
  if (!dependencies) throw new EpicSaveFailure("legendary-unavailable");
  const key = levelKeys.game("epic", game.objectId);
  const previous = managedSessions.get(key);
  if (previous?.closed) await finishClosedManagedEpicSession(key, previous);
  const cloud = getEpicCloudSaveService();
  let session = await cloud.capture(
    game.objectId,
    controller.signal,
    options.winePrefixPath,
    options.epicOffline === true
  );
  const actual = await fs.realpath(actualExecutable).catch(() => null);
  if (!actual || path.relative(session.installed.executablePath, actual) !== "")
    throw new EpicSaveFailure("invalid-path");
  if (managedSessions.has(key)) throw new EpicSaveFailure("game-running");
  if (options.epicOffline && session.installed.can_run_offline !== true)
    throw new EpicSaveFailure("not-installable");
  let resources: LaunchResources | undefined;
  try {
    if (process.platform === "linux") {
      const runtime = await import("../linux-runtime");
      const context = await runtime.ensureEpicLinuxPrerequisites({
        game,
        target: session.target,
        installed: session.installed,
        signal: controller.signal,
        offline: options.epicOffline,
        onStatus: options.onStatus,
      });
      if (session.installed.prereq_info)
        await dependencies.installation.confirmPrerequisites(
          session.target,
          session.installed,
          controller.signal
        );
      const lease = await runtime.acquireEpicLinuxPrefixSession(
        context,
        controller.signal
      );
      resources = { linuxContext: context, lease, controller };
      // Prefix preparation can create or replace its profile; capture save paths again.
      session = await cloud.capture(
        game.objectId,
        controller.signal,
        context.winePrefixPath,
        options.epicOffline === true
      );
      session.linuxPrefixLeaseId = lease.id;
      preparedResources.set(session, resources);
      resources.token = await prepareEpicOwnershipToken(
        dependencies.runtime.workspace(session.target),
        game.objectId,
        session.installed.requires_ot === true && options.epicOffline !== true,
        (directory) =>
          runtime.mapEpicLinuxPath(context, directory, controller.signal)
      );
    }
    await options.beforeSaveSync?.(resources?.linuxContext.winePrefixPath);
    await cloud.beforeLaunch(
      session,
      options.epicSavePolicy === "local-once" || options.epicOffline === true
    );
    const result = options.epicOffline
      ? await dependencies.runtime.runOfflineLaunch(session.target, {
          signal: controller.signal,
        })
      : await dependencies.runtime.runJson(
          session.target,
          [
            "launch",
            session.target.artifactId,
            "--json",
            "--no-wine",
            ...(options.epicSkipUpdateCheck ? ["--skip-version-check"] : []),
          ],
          { signal: controller.signal }
        );
    let parameters = parseEpicLaunchParameters(
      result,
      session.installed.installPath,
      session.installed.executablePath,
      path,
      process.platform === "linux"
    );
    if (resources) {
      const [executable, workingDirectory] = await Promise.all([
        resolveEpicWindowsPath(
          session.installed.installPath,
          path.relative(session.installed.installPath, parameters.executable)
        ),
        path.relative(
          session.installed.installPath,
          parameters.workingDirectory
        ) === ""
          ? Promise.resolve(session.installed.installPath)
          : resolveEpicWindowsPath(
              session.installed.installPath,
              path.relative(
                session.installed.installPath,
                parameters.workingDirectory
              )
            ),
      ]);
      if (!executable || !workingDirectory)
        throw new EpicSaveFailure("invalid-path");
      parameters = await resources.token!.translate({
        ...parameters,
        executable,
        workingDirectory,
      });
    }
    const [realExecutable, realWorkingDirectory] = await Promise.all([
      fs.realpath(parameters.executable),
      fs.realpath(parameters.workingDirectory),
    ]);
    if (
      path.relative(session.installed.executablePath, realExecutable) !== "" ||
      (path.relative(session.installed.installPath, realWorkingDirectory) !==
        "" &&
        !isPathInside(session.installed.installPath, realWorkingDirectory))
    )
      throw new EpicSaveFailure("invalid-path");
    dependencies.runtime.assertCurrent(session.target, controller.signal);
    return {
      parameters: {
        ...parameters,
        executable: realExecutable,
        workingDirectory: realWorkingDirectory,
      },
      session,
      linuxContext: resources?.linuxContext,
      linuxLease: resources?.lease,
    };
  } catch (error) {
    if (resources) {
      preparedResources.set(session, resources);
      await releaseResources(session);
    }
    throw error;
  }
}

export async function launchPreparedEpicLinuxGame(
  session: EpicSaveSession,
  parameters: EpicLaunchParameters,
  options: {
    launchOptions?: string | null;
    useGamemode?: boolean;
    useMangohud?: boolean;
    onStatus?: UmuStatusListener;
  } = {}
): Promise<UmuProcessHandle> {
  const resources = preparedResources.get(session);
  if (!resources || resources.controller.signal.aborted)
    throw new EpicSaveFailure("operation-cancelled");
  const runtime = await import("../linux-runtime");
  if (
    preparedResources.get(session) !== resources ||
    resources.controller.signal.aborted
  )
    throw new EpicSaveFailure("operation-cancelled");
  resources.spawnPending = true;
  resources.spawnPromise = runtime.launchEpicLinuxGame(
    parameters,
    resources.linuxContext,
    {
      ...options,
      lease: resources.lease,
      signal: resources.controller.signal,
      onSpawn: (handle) => {
        resources.handle = handle;
        recordManagedEpicProcess(
          session,
          handle.pid,
          {
            invocationId: handle.invocationId,
            winePrefixPath: resources.linuxContext.winePrefixPath,
            rootStartTime: handle.rootStartTime,
          },
          handle
        );
      },
      wasGameDetected: () => {
        const entry = managedSessions.get(
          levelKeys.game("epic", session.objectId)
        );
        return (
          entry?.session === session &&
          (entry.detected || entry.processObserved)
        );
      },
    }
  );
  try {
    const handle = await resources.spawnPromise;
    resources.handle = handle;
    if (resources.controller.signal.aborted) {
      await handle.terminate();
      throw new EpicSaveFailure("operation-cancelled");
    }
    return handle;
  } finally {
    resources.spawnPending = false;
  }
}
