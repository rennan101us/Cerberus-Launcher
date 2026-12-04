import { levelKeys } from "@main/level";
import { getEpicCloudSaveService } from "../cloud-saves";
import { EpicSaveFailure } from "../cloud-save-protocol.js";
import { preparations, preparedResources, managedSessions, finishClosedManagedEpicSession, dependencies, releaseResources } from "./launch-part-1";

export async function clearManagedEpicSessions() {
  // Snapshot previously failed preparations before aborting current operations.
  const retryCleanup =
    process.platform === "linux"
      ? (await import("../linux-runtime")).retryEpicLinuxCleanup()
      : Promise.resolve();
  for (const controller of preparations.keys()) controller.abort();
  for (const resources of preparedResources.values()) {
    if (!resources.handle || resources.spawnPending)
      resources.controller.abort();
  }
  const preparationResults = await Promise.allSettled([
    ...preparations.values(),
    retryCleanup,
  ]);
  const cleanup: Promise<unknown>[] = [];
  for (const entry of managedSessions.values()) {
    if (entry.closed) {
      cleanup.push(
        finishClosedManagedEpicSession(
          levelKeys.game("epic", entry.session.objectId),
          entry
        )
      );
      continue;
    }
    if (entry.playtime) dependencies?.playtime?.discard(entry.playtime);
    if (
      entry.resources?.handle &&
      !entry.resources.spawnPending &&
      !entry.resources.controller.signal.aborted
    ) {
      entry.playtime = undefined;
      entry.disconnected = true;
      // Keep only process/resource attribution until real exit, even after signout.
      continue;
    }
    clearTimeout(entry.timer);
    getEpicCloudSaveService().endSession(entry.session);
    cleanup.push(releaseResources(entry.session, true));
    managedSessions.delete(levelKeys.game("epic", entry.session.objectId));
  }
  for (const [session, resources] of preparedResources) {
    if (!resources.handle || resources.controller.signal.aborted)
      cleanup.push(releaseResources(session, true));
  }
  // Cancellation is an expected result; a cleanup failure retains its lease.
  const results = [
    ...preparationResults,
    ...(await Promise.allSettled(cleanup)),
  ];
  if (
    results.some(
      (result) =>
        result.status === "rejected" &&
        (result.reason as { code?: string }).code === "cleanup-failed"
    )
  )
    throw new EpicSaveFailure("cleanup-failed");
}
