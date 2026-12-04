import { registerEvent } from "../register-event";
import { UpdateManager } from "@main/services/update-manager";

export const restartAndInstallUpdate = async () => {
  await UpdateManager.restartAndInstallUpdate();
};

const restartAndInstallUpdateEvent = async (
  _event: Electron.IpcMainInvokeEvent
) => restartAndInstallUpdate();

registerEvent("restartAndInstallUpdate", restartAndInstallUpdateEvent);
