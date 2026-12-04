import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import type { CrossOverProvisionProgress } from "@types";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "./crossover-detector";
import { logger } from "../logger";
import { CrossOverProvisionerLayer5 } from "./provisioner/crossover-provisioner-layer-5";
import { execFileAsync } from "./provisioner/crossover-provisioner-shared";

export class CrossOverProvisioner extends CrossOverProvisionerLayer5 {
  public static async downloadAndInstallCrossOver(
    onProgress?: (progress: CrossOverProvisionProgress) => void
  ): Promise<string> {
    const updateProgress = (
      phase: CrossOverProvisionProgress["phase"],
      progress: number,
      message?: string,
      error?: string
    ) => {
      onProgress?.({ phase, progress, message, error });
    };

    updateProgress("checking", 0, "Checking BloodWine release...");
    const release = await CrossOverDetector.checkLatestRelease();
    const downloadUrl =
      release.downloadUrl ||
      "https://media.codeweavers.com/pub/crossover/cxmac/demo/crossover-26.3.0.zip";

    const tmpDir = path.join(os.tmpdir(), "hydra-crossover-install");
    if (!fs.existsSync(tmpDir)) {
      await fs.promises.mkdir(tmpDir, { recursive: true });
    }
    const zipPath = path.join(tmpDir, "crossover.zip");

    updateProgress("downloading", 5, "Downloading BloodWine Engine...");

    // Download stream with progress
    const response = await fetch(downloadUrl, {
      headers: {
        "User-Agent": "CrossOver/26.3.0 Sparkle/1.26.0",
      },
    });

    if (!response.ok || !response.body) {
      throw new Error(`Failed to download BloodWine: HTTP ${response.status}`);
    }

    const contentLength =
      Number(response.headers.get("content-length")) || 380_000_000;
    let downloadedBytes = 0;

    const fileStream = fs.createWriteStream(zipPath);
    const reader = response.body.getReader();

    let isReading = true;
    while (isReading) {
      const { done, value } = await reader.read();
      if (done) {
        isReading = false;
        break;
      }
      if (value) {
        fileStream.write(Buffer.from(value));
        downloadedBytes += value.length;
        const pct = Math.min(
          85,
          5 + Math.round((downloadedBytes / contentLength) * 80)
        );
        updateProgress(
          "downloading",
          pct,
          `Downloading BloodWine (${Math.round(downloadedBytes / 1024 / 1024)} MB)...`
        );
      }
    }
    fileStream.end();

    await new Promise<void>((resolve, reject) => {
      fileStream.on("finish", resolve);
      fileStream.on("error", reject);
    });

    updateProgress(
      "extracting",
      88,
      "Setting up BloodWine runtime in Applications..."
    );

    // Target installation directory: prefer /Applications, fallback to ~/Applications
    let targetAppsDir = "/Applications";
    try {
      await fs.promises.access(targetAppsDir, fs.constants.W_OK);
    } catch {
      targetAppsDir = path.join(os.homedir(), "Applications");
      if (!fs.existsSync(targetAppsDir)) {
        await fs.promises.mkdir(targetAppsDir, { recursive: true });
      }
    }

    // Extract using ditto for full macOS bundle preservation
    await execFileAsync("/usr/bin/ditto", ["-xk", zipPath, targetAppsDir], {
      timeout: 120_000,
    });

    const targetAppPath = path.join(targetAppsDir, "CrossOver.app");

    // Remove quarantine flag
    await execFileAsync("/usr/bin/xattr", [
      "-dr",
      "com.apple.quarantine",
      targetAppPath,
    ]).catch(() => null);

    // Clean up zip
    await fs.promises
      .rm(tmpDir, { recursive: true, force: true })
      .catch(() => null);

    updateProgress(
      "configuring",
      95,
      "Aplicando configurações padrão do ambiente BloodWine..."
    );

    // Silent environment initialization
    await this.resetRW();

    // Ensure default bottle
    await this.ensureBottle(DEFAULT_BOTTLE_NAME).catch((err) => {
      logger.warn("[BloodWine] Initial bottle setup warning", err);
    });

    updateProgress("done", 100, "BloodWine setup completed!");
    return targetAppPath;
  }
}
