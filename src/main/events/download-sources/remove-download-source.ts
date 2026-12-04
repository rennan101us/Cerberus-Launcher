import { downloadSourcesSublevel, nxCloudStreamsSublevel } from "@main/level";
import { registerEvent } from "../register-event";
import { NxCloudScraperService } from "@main/services/nxnative/nx-cloud-scraper-service";
import {
  ExclusiveRepacksSourceService,
  isPcPortSource,
} from "@main/services/pc-port/pc-port-source-service";

const removeDownloadSource = async (
  _event: Electron.IpcMainInvokeEvent,
  removeAll = false,
  downloadSourceId?: string
) => {
  const target =
    !removeAll && downloadSourceId
      ? await downloadSourcesSublevel.get(downloadSourceId).catch(() => null)
      : null;

  const isSwitchOnly = target?.sourceKind === "switch";
  const hasPcPortItems =
    isPcPortSource(target) || target?.sourceKind === "master";

  if (removeAll) {
    await downloadSourcesSublevel.clear();
    await nxCloudStreamsSublevel.clear();
    await ExclusiveRepacksSourceService.clearAllItems();
  } else if (downloadSourceId) {
    await downloadSourcesSublevel.del(downloadSourceId);
    if (isSwitchOnly) {
      await NxCloudScraperService.syncAllSwitchSources();
    }
    if (hasPcPortItems) {
      await ExclusiveRepacksSourceService.removeItemsForSource(
        downloadSourceId
      );
    }
  }
};

registerEvent("removeDownloadSource", removeDownloadSource);
