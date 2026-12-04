import { downloadSourcesSublevel } from "@main/level";
import { HydraApi } from "@main/services/hydra-api";
import { logger } from "@main/services";
import { summarizeNetworkError } from "@main/services/network-error-summary";
import { DownloadSource } from "@types";

const MIGRATION_REQUEST_TIMEOUT_MS = 30_000;
const PERMANENT_MIGRATION_ERROR_STATUSES = new Set([400, 404, 422]);

type MigratableDownloadSource = DownloadSource & {
  migrationSkipped?: boolean;
};

export const migrateDownloadSources = async () => {
  const downloadSources = downloadSourcesSublevel.iterator();

  for await (const [key, rawValue] of downloadSources) {
    const value = rawValue as MigratableDownloadSource;
    const url = typeof value.url === "string" ? value.url.trim() : "";

    if (
      !value.isRemote &&
      !value.migrationSkipped &&
      value.sourceKind !== "switch" &&
      !key.startsWith("switch_") &&
      /^https?:\/\//i.test(url)
    ) {
      try {
        const downloadSource = await HydraApi.post<DownloadSource>(
          "/download-sources",
          {
            url,
          },
          { needsAuth: false, timeout: MIGRATION_REQUEST_TIMEOUT_MS }
        );

        await downloadSourcesSublevel.put(downloadSource.id, {
          ...downloadSource,
          isRemote: true,
          createdAt: new Date().toISOString(),
        });

        await downloadSourcesSublevel.del(key);
      } catch (error) {
        const summary = summarizeNetworkError(error);
        const status =
          typeof summary === "object" && summary !== null && "status" in summary
            ? Number((summary as { status?: number }).status)
            : undefined;

        if (status && PERMANENT_MIGRATION_ERROR_STATUSES.has(status)) {
          await downloadSourcesSublevel
            .put(key, {
              ...value,
              migrationSkipped: true,
            } as DownloadSource)
            .catch(() => {});
          logger.warn(
            `Skipping permanent download source migration failure for ${key} (HTTP ${status})`
          );
        } else {
          logger.error(
            `Failed to migrate download source ${key}:`,
            summary
          );
        }
      }
    }
  }
};
