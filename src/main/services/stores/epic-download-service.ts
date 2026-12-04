import fs from "node:fs";
import path from "node:path";
import { downloadsSublevel, levelKeys } from "@main/level";
import { WindowManager } from "@main/services/window-manager";
import { getLegendaryConfigDir, runLegendary } from "./legendary-cli";
import { EpicDownloadServiceImplLayer2 } from "./epic-download-service-parts/epic-download-service-layer-2";
import type { LegendaryDryRunJson } from "./epic-download-service-parts/epic-download-service-shared";
export * from "./epic-download-service-parts/epic-download-service-shared";

export class EpicDownloadServiceImpl extends EpicDownloadServiceImplLayer2 {
  public async cancelDownload(appName: string): Promise<void> {
    const entry = this.activeDownloads.get(appName);
    if (entry) {
      entry.cancelled = true;
      entry.abortController.abort();
    }
    await downloadsSublevel
      .del(levelKeys.game("epic", appName))
      .catch(() => {});
    WindowManager.sendToAppWindows("on-library-batch-complete");
  }

  public async getLaunchParameters(appName: string): Promise<{
    args: string[];
    env: Record<string, string>;
  } | null> {
    const installedPath = path.join(getLegendaryConfigDir(), "installed.json");
    if (!fs.existsSync(installedPath)) return null;

    let res = await runLegendary([
      "launch",
      appName,
      "--dry-run",
      "--json",
    ]).catch(() => null);
    if (!res || res.code !== 0) {
      res = await runLegendary([
        "launch",
        appName,
        "--dry-run",
        "--json",
        "--offline",
      ]).catch(() => null);
    }
    if (!res || res.code !== 0) return null;

    try {
      const parsed = JSON.parse(res.stdout) as LegendaryDryRunJson;
      const args = [
        ...(Array.isArray(parsed.game_parameters)
          ? parsed.game_parameters
          : []),
        ...(Array.isArray(parsed.user_parameters)
          ? parsed.user_parameters
          : []),
        ...(Array.isArray(parsed.egl_parameters) ? parsed.egl_parameters : []),
      ];
      return {
        args,
        env: parsed.environment ?? {},
      };
    } catch {
      return null;
    }
  }
}

export const EpicDownloadService = new EpicDownloadServiceImpl();
