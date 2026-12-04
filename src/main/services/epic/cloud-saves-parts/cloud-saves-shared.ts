import { AsyncLocalStorage } from "node:async_hooks";
import type { EpicCloudSaveState } from "@types";
import type { LegendaryManagedRuntime, EpicManagedTarget } from "../legendary-managed-runtime";
import type { EpicInstallationService, EpicInstalledGame } from "../installation";
import { type EpicSaveMetadata } from "../cloud-save-protocol.js";
import type { EpicCloudSaveSource } from "../cloud-save-source";

export interface EpicCloudSaveDependencies {
  runtime: LegendaryManagedRuntime;
  installation: EpicInstallationService;
  source: Pick<EpicCloudSaveSource, "latest">;
  emit(state: EpicCloudSaveState): void;
}

export interface EpicSaveSession {
  objectId: string;
  target: EpicManagedTarget;
  installed: EpicInstalledGame;
  metadata: EpicSaveMetadata;
  savePath: string | null;
  automaticSync: boolean;
  generation: number;
  winePrefixPath?: string;
  prefixGeneration?: string | null;
  savePathSource?: "automatic" | "custom";
  /** The launch owns this lease until its post-exit save operation finishes. */
  linuxPrefixLeaseId?: string;
}

export interface EpicPostExitTask {
  session: EpicSaveSession;
  controller: AbortController;
  commandStarted: boolean;
  promise: Promise<EpicCloudSaveState | undefined>;
}

export let saveOperationTail: Promise<unknown> = Promise.resolve();

export let saveOperationActive = false;

export const saveOperationContext = new AsyncLocalStorage<boolean>();

export const withSaveFileGate = <T>(task: () => Promise<T>) => {
  if (saveOperationContext.getStore()) return task();
  const result = saveOperationTail
    .catch(() => undefined)
    .then(async () => {
      saveOperationActive = true;
      try {
        return await saveOperationContext.run(true, task);
      } finally {
        saveOperationActive = false;
      }
    });
  saveOperationTail = result.catch(() => undefined);
  return result;
};

export const runWithHydraSaveGuard = <T>(task: () => Promise<T>) =>
  withSaveFileGate(task);

export const isEpicSaveFileOperationActive = () => saveOperationActive;
