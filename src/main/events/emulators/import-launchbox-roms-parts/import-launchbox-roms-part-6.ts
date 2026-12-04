import { randomUUID } from "node:crypto";
import { registerEvent } from "../../register-event";
import { setActiveClassicsImport, updateActiveClassicsImport } from "../classics-import-state";
import { WindowManager } from "@main/services";
import type { EmulatorSystem } from "@types";
import { inflight } from "./import-launchbox-roms-part-1";
import { runLaunchboxImport, CLASSICS_IMPORT_PROGRESS_CHANNEL } from "./import-launchbox-roms-part-5";
import type { FolderInput, CancelSignal } from "./import-launchbox-roms-part-1";

export const importLaunchboxRoms = async (
  _event: Electron.IpcMainInvokeEvent,
  system: EmulatorSystem,
  folders: FolderInput[],
  language: string
) => {
  const requestId = randomUUID();
  const signal: CancelSignal = {
    cancelled: false,
    abortController: new AbortController(),
  };
  inflight.set(requestId, signal);

  setActiveClassicsImport({
    requestId,
    system,
    phase: "scanning",
    processed: 0,
    total: 0,
    percent: 0,
    currentFile: null,
    status: null,
    discovered: 0,
    matched: 0,
    sizeBytes: 0,
  });
  WindowManager.sendToAppWindows("on-classics-import-status", true);

  void (async () => {
    try {
      const result = await runLaunchboxImport(
        system,
        folders,
        language,
        signal,
        (payload) => {
          updateActiveClassicsImport({
            phase: payload.phase,
            processed: payload.processed,
            total: payload.total,
            percent: payload.percent,
            currentFile: payload.currentFile,
            status: payload.status,
            discovered: payload.discovered,
            matched: payload.matched,
            sizeBytes: payload.sizeBytes,
          });
          WindowManager.sendToAppWindows(CLASSICS_IMPORT_PROGRESS_CHANNEL, {
            requestId,
            system,
            ...payload,
          });
        }
      );

      WindowManager.sendToAppWindows(CLASSICS_IMPORT_PROGRESS_CHANNEL, {
        type: result.cancelled ? "cancelled" : "done",
        requestId,
        system,
        fileCount: result.fileCount,
        sizeBytes: result.sizeBytes,
        matched: result.matched,
        unmatched: result.unmatched,
        unmatchedFiles: result.unmatchedFiles,
        unsupportedPackages: result.unsupportedPackages,
      });
    } catch (err) {
      WindowManager.sendToAppWindows(CLASSICS_IMPORT_PROGRESS_CHANNEL, {
        type: "error",
        requestId,
        system,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      inflight.delete(requestId);
      setActiveClassicsImport(null);
      WindowManager.sendToAppWindows("on-classics-import-status", false);
    }
  })();

  return { requestId };
};

export const cancelLaunchboxImport = async (
  _event: Electron.IpcMainInvokeEvent,
  requestId: string
) => {
  const signal = inflight.get(requestId);
  if (signal) {
    signal.cancelled = true;
    signal.abortController?.abort();
  }
};

registerEvent("importLaunchboxRoms", importLaunchboxRoms);

registerEvent("cancelLaunchboxImport", cancelLaunchboxImport);
