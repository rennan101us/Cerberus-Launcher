import fs from "node:fs";
import { HYDRA_DECKY_PLUGIN_LOCATION } from "@main/constants";
import { logger } from "./logger";
import { DeckyPluginLayer1 } from "./decky-plugin-parts/decky-plugin-layer-1";
export * from "./decky-plugin-parts/decky-plugin-shared";

export class DeckyPlugin extends DeckyPluginLayer1 {
  public static async checkPluginVersion(): Promise<{
    exists: boolean;
    outdated: boolean;
    currentVersion: string | null;
    expectedVersion: string;
  }> {
    try {
      const releaseInfo = await this.getDeckyReleaseInfo();

      if (!fs.existsSync(HYDRA_DECKY_PLUGIN_LOCATION)) {
        logger.log("Hydra Decky plugin folder not found, installing...");

        try {
          await this.updatePlugin();

          // Read the actual installed version from package.json
          const packageJsonPath = this.getPackageJsonPath();
          if (fs.existsSync(packageJsonPath)) {
            const packageJsonContent = fs.readFileSync(
              packageJsonPath,
              "utf-8"
            );
            const packageJson = JSON.parse(packageJsonContent);
            return {
              exists: true,
              outdated: false,
              currentVersion: packageJson.version,
              expectedVersion: releaseInfo.version,
            };
          }

          return {
            exists: true,
            outdated: false,
            currentVersion: releaseInfo.version,
            expectedVersion: releaseInfo.version,
          };
        } catch (error) {
          logger.error("Failed to install plugin:", error);
          return {
            exists: false,
            outdated: true,
            currentVersion: null,
            expectedVersion: releaseInfo.version,
          };
        }
      }

      const packageJsonPath = this.getPackageJsonPath();

      try {
        if (!fs.existsSync(packageJsonPath)) {
          logger.log(
            "Hydra Decky plugin package.json not found, installing..."
          );

          await this.updatePlugin();

          // Read the actual installed version from package.json
          if (fs.existsSync(packageJsonPath)) {
            const packageJsonContent = fs.readFileSync(
              packageJsonPath,
              "utf-8"
            );
            const packageJson = JSON.parse(packageJsonContent);
            return {
              exists: true,
              outdated: false,
              currentVersion: packageJson.version,
              expectedVersion: releaseInfo.version,
            };
          }

          return {
            exists: true,
            outdated: false,
            currentVersion: releaseInfo.version,
            expectedVersion: releaseInfo.version,
          };
        }

        const packageJsonContent = fs.readFileSync(packageJsonPath, "utf-8");
        const packageJson = JSON.parse(packageJsonContent);
        const currentVersion = packageJson.version;
        const isOutdated = currentVersion !== releaseInfo.version;

        if (isOutdated) {
          logger.log(
            `Hydra Decky plugin is outdated. Current: ${currentVersion}, Expected: ${releaseInfo.version}`
          );

          await this.updatePlugin();

          if (fs.existsSync(packageJsonPath)) {
            const updatedPackageJsonContent = fs.readFileSync(
              packageJsonPath,
              "utf-8"
            );
            const updatedPackageJson = JSON.parse(updatedPackageJsonContent);
            return {
              exists: true,
              outdated: false,
              currentVersion: updatedPackageJson.version,
              expectedVersion: releaseInfo.version,
            };
          }

          return {
            exists: true,
            outdated: false,
            currentVersion: releaseInfo.version,
            expectedVersion: releaseInfo.version,
          };
        } else {
          logger.log(`Hydra Decky plugin is up to date (${currentVersion})`);
        }

        return {
          exists: true,
          outdated: isOutdated,
          currentVersion,
          expectedVersion: releaseInfo.version,
        };
      } catch (error) {
        logger.error(`Error checking Hydra Decky plugin version: ${error}`);
        return {
          exists: false,
          outdated: true,
          currentVersion: null,
          expectedVersion: releaseInfo.version,
        };
      }
    } catch (error) {
      logger.error(`Error fetching release info: ${error}`);
      return {
        exists: false,
        outdated: true,
        currentVersion: null,
        expectedVersion: "unknown",
      };
    }
  }
}
