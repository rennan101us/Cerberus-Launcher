import { registerEvent } from "../register-event";
import {
  getCerberusStorageRootState,
  setCerberusStorageRoot,
} from "@main/services/storage-root";
import { db, levelKeys } from "@main/level";
import type { UserPreferences } from "@types";

const getCerberusStorageRoot = async () => {
  return getCerberusStorageRootState();
};

const configureCerberusStorageRoot = async (
  _event: Electron.IpcMainInvokeEvent,
  targetPath: string,
  options?: { migrateExisting?: boolean; relaunch?: boolean }
) => {
  const result = setCerberusStorageRoot(targetPath, options);

  try {
    const currentPrefs =
      (await db.get<string, UserPreferences | null>(levelKeys.userPreferences, {
        valueEncoding: "json",
      })) ?? {};

    await db.put<string, UserPreferences>(
      levelKeys.userPreferences,
      {
        ...currentPrefs,
        cerberusCacheRoot: result.rootPath,
        downloadsPath: currentPrefs.downloadsPath || result.subfolders.downloads,
      },
      { valueEncoding: "json" }
    );
  } catch {
    // Non-fatal if DB is not ready yet
  }

  return result;
};

registerEvent("getCerberusStorageRoot", getCerberusStorageRoot);
registerEvent("setCerberusStorageRoot", configureCerberusStorageRoot);
