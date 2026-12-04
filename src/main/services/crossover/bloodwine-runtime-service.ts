import fs from "node:fs";
import path from "node:path";
import type {
  BloodWineRuntimeStatus,
  CrossOverProvisionProgress,
} from "@types";
import { downloadToFile, removeFileQuietly } from "../download-to-file";
import { logger } from "../logger";
import { BloodWineRuntimeServiceLayer2 } from "./bloodwine/bloodwine-layer-2";
import {
  execFileAsync,
  WINE_CROSSOVER_RELEASES_API,
  DXMT_RELEASES_API,
} from "./bloodwine/bloodwine-shared";

export class BloodWineRuntimeService extends BloodWineRuntimeServiceLayer2 {
  public static async installBloodWineStandalone(
    onProgress?: (progress: CrossOverProvisionProgress) => void
  ): Promise<BloodWineRuntimeStatus> {
    const runtimeRoot = this.getRuntimeRoot();
    await fs.promises.mkdir(runtimeRoot, { recursive: true });

    onProgress?.({
      phase: "downloading",
      progress: 5,
      message:
        "Consultando build mais recente do BloodWine (wine-crossover)...",
    });

    const relRes = await fetch(WINE_CROSSOVER_RELEASES_API, {
      headers: { "User-Agent": "Cerberus-Launcher" },
    });
    if (!relRes.ok) {
      throw new Error(
        `Falha ao consultar releases do wine-crossover (HTTP ${relRes.status})`
      );
    }
    const releases = (await relRes.json()) as Array<{
      tag_name?: string;
      assets?: Array<{ name: string; browser_download_url: string }>;
    }>;

    let downloadUrl: string | null = null;
    let engineVersion: string | null = null;
    for (const rel of releases) {
      const asset = rel.assets?.find(
        (a) =>
          a.name.toLowerCase().includes("wine-crossover") &&
          (a.name.endsWith(".tar.xz") || a.name.endsWith(".tar.gz"))
      );
      if (asset) {
        downloadUrl = asset.browser_download_url;
        engineVersion = rel.tag_name ?? asset.name;
        break;
      }
    }

    if (!downloadUrl) {
      throw new Error(
        "Nenhum pacote wine-crossover compatível encontrado no GitHub."
      );
    }

    const archivePath = path.join(runtimeRoot, "bloodwine-engine.tar.xz");
    try {
      await downloadToFile(downloadUrl, archivePath, (pct) => {
        onProgress?.({
          phase: "downloading",
          progress: 10 + Math.round(pct * 0.55),
          message: `Baixando BloodWine Engine (${engineVersion})... ${pct}%`,
        });
      });

      onProgress?.({
        phase: "extracting",
        progress: 70,
        message: "Extraindo BloodWine Standalone...",
      });

      await execFileAsync("/usr/bin/tar", [
        "-xf",
        archivePath,
        "-C",
        runtimeRoot,
      ]);
    } finally {
      await removeFileQuietly(archivePath);
    }

    // Install open-source DXMT backend automatically as zero-login Metal backend
    try {
      onProgress?.({
        phase: "configuring",
        progress: 85,
        message: "Instalando tradutor gráfico DXMT (DirectX 11 → Metal)...",
      });
      const dxmtRes = await fetch(DXMT_RELEASES_API, {
        headers: { "User-Agent": "Cerberus-Launcher" },
      });
      if (dxmtRes.ok) {
        const dxmtRel = (await dxmtRes.json()) as {
          assets?: Array<{ name: string; browser_download_url: string }>;
        };
        const dxmtAsset = dxmtRel.assets?.find((a) =>
          a.name.endsWith(".tar.gz")
        );
        if (dxmtAsset) {
          const dxmtArchive = path.join(runtimeRoot, "dxmt.tar.gz");
          const dxmtDir = this.getDxmtDir();
          await fs.promises.mkdir(dxmtDir, { recursive: true });
          try {
            await downloadToFile(
              dxmtAsset.browser_download_url,
              dxmtArchive,
              () => {}
            );
            await execFileAsync("/usr/bin/tar", [
              "-xzf",
              dxmtArchive,
              "-C",
              dxmtDir,
            ]);
          } finally {
            await removeFileQuietly(dxmtArchive);
          }
        }
      }
    } catch (dxmtErr) {
      logger.warn("[BloodWine] Optional DXMT download failed", dxmtErr);
    }

    await fs.promises.writeFile(
      path.join(runtimeRoot, "runtime-meta.json"),
      JSON.stringify(
        {
          engineVersion,
          installedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      "utf-8"
    );

    this.setRuntimeMode("bloodwine_standalone");

    onProgress?.({
      phase: "done",
      progress: 100,
      message: "BloodWine Standalone instalado e pronto (sem trial)!",
    });

    return this.getStatus();
  }
}
