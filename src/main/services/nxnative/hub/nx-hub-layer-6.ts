import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { type ChildProcess } from "node:child_process";
import { AppLogHub } from "@main/services/app-log-hub";
import { CerberusPathsService } from "@main/services/cerberus-paths";
import { NxPathsService } from "../nx-paths";
import { NxRepoService } from "../nx-repo-service";
import { getCurrentShaderChain, sanitizeFrameworkArtifacts, validateFramework } from "../nx-build-helpers";
import { NxHubServiceLayer5 } from "./nx-hub-layer-5";
import { execFileAsync } from "./nx-hub-shared";

export class NxHubServiceLayer6 extends NxHubServiceLayer5 {
  public static async deployRegisteredGameToDevice(options: {
    titleId: string;
    gameTitle: string;
    gameDirectory?: string | null;
    stagingDir?: string | null;
    outputDir?: string | null;
    deviceId: string;
    teamId?: string | null;
    onProgress?: (ev: {
      phase: "stage" | "step" | "progress";
      stageName?: string;
      stageIndex?: number;
      stageTotal?: number;
      step?: string;
      fraction?: number;
    }) => void;
    onProcessSpawned?: (proc: ChildProcess | null) => void;
  }): Promise<{ ok: boolean; outputPath?: string; error?: string }> {
    const nxRepo = await NxPathsService.resolveNxnativePath();
    if (!nxRepo.isValid) {
      return { ok: false, error: "Repositório nxnative não encontrado." };
    }

    await NxRepoService.ensurePristineMainState(nxRepo.path);

    const cleanTid = options.titleId.trim().toUpperCase();
    const { frameworksDir, projectDir, derivedDataDir } =
      await this.getHubDirectories();
    const expectedChain = getCurrentShaderChain(nxRepo.path);
    const library = await this.loadShellLibrary();
    const validFwPaths: string[] = [];
    for (const g of library.games) {
      if (!fs.existsSync(g.framework)) continue;
      sanitizeFrameworkArtifacts(g.framework);
      const fwCheck = validateFramework(g.framework, expectedChain);
      if (fwCheck.valid) {
        validFwPaths.push(g.framework);
      } else {
        AppLogHub.warn(
          "build",
          `[NxN Hub] Excluindo framework incompatível "${g.name}" (${path.basename(g.framework)}): ${fwCheck.reason}`
        );
      }
    }

    if (validFwPaths.length === 0) {
      return {
        ok: false,
        error: `Nenhum framework DmGame compatível encontrado em ${frameworksDir}. Porte o jogo para iOS primeiro.`,
      };
    }

    const discoveredTeams = await this.discoverSigningTeams();
    let teamId = options.teamId?.trim() || library.team?.trim() || "";
    if (!teamId || !discoveredTeams.some((t) => t.id === teamId)) {
      if (discoveredTeams.length > 0) {
        teamId = discoveredTeams[0].id;
      } else {
        teamId = teamId || "0000000000";
      }
    }

    const python = NxPathsService.findBestPython(nxRepo.path);
    const pythonPath = python.path || "/usr/bin/python3";
    const stagingDir =
      options.stagingDir || (await NxPathsService.getStagingDirectory());
    const tempDir = await NxPathsService.getTempDirectory(stagingDir);
    const [appSupportDir, nx2aHome, cacheRoot] = await Promise.all([
      NxPathsService.getAppSupportDirectory(),
      NxPathsService.getNx2AndroidHomeDirectory(),
      CerberusPathsService.getCacheRoot(),
    ]);
    const bundledEnv = NxPathsService.getBundledPythonEnv({
      pythonPath,
      nxnativeDir: nxRepo.path,
      stagingDir,
      nx2aHome,
      cacheRoot,
    });
    const buildShellScript = path.join(
      nxRepo.path,
      "dm",
      "ios",
      "tools",
      "build_shell.sh"
    );
    const frontendIosPath = path.join(nxRepo.path, "frontend-ios");

    const shellEnv: NodeJS.ProcessEnv = {
      ...bundledEnv,
      SHELL_DIR: projectDir,
      DM_SHELL_FRAMEWORKS: validFwPaths.join("\n"),
      DM_BUNDLE_ID: library.bundleID,
      DM_TEAM_ID: teamId,
      DM_SHELL_NAME: "NxN Launcher",
      DM_SHELL_PACKAGE: frontendIosPath,
      DM_XCODE_DERIVED_DATA: derivedDataDir,
      FONT_PY: pythonPath,
      TMPDIR: tempDir,
      TEMP: tempDir,
      TMP: tempDir,
      NXNATIVE_DATA_DIR: appSupportDir,
    };

    this.ensureBridgingHeaderPatched(nxRepo.path);

    // 1. Prepare DmShell.xcodeproj with all registered game frameworks
    options.onProgress?.({
      phase: "stage",
      stageName: `Compilando e instalando NxN Launcher (${validFwPaths.length} jogos) no dispositivo`,
      stageIndex: 2,
      stageTotal: 3,
    });
    AppLogHub.step(
      "build",
      `[NxN Hub] Preparando DmShell.xcodeproj com ${validFwPaths.length} jogo(s)...`
    );

    try {
      await execFileAsync("/bin/bash", [buildShellScript, "--prepare-xcode"], {
        cwd: nxRepo.path,
        env: shellEnv,
        timeout: 45_000,
      });
    } catch (err) {
      return {
        ok: false,
        error: `Falha ao preparar projeto DmShell.xcodeproj: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    const xcodeProjPath = path.join(projectDir, "DmShell.xcodeproj");
    AppLogHub.step(
      "build",
      `[NxN Hub] Compilando DmShell.app via xcodebuild para o dispositivo ${options.deviceId}...`
    );

    try {
      await execFileAsync(
        "/usr/bin/xcrun",
        [
          "xcodebuild",
          "-project",
          xcodeProjPath,
          "-scheme",
          "DmShell",
          "-configuration",
          "Release",
          "-destination",
          `id=${options.deviceId}`,
          "-derivedDataPath",
          derivedDataDir,
          "-allowProvisioningUpdates",
          `DEVELOPMENT_TEAM=${teamId}`,
          "build",
        ],
        {
          cwd: projectDir,
          env: shellEnv,
          timeout: 300_000,
          maxBuffer: 16 * 1024 * 1024,
        }
      );
    } catch (err) {
      const errStr = err instanceof Error ? err.message : String(err);
      let hint = "verifique seu Signing Team e certificado Apple Development";
      if (
        errStr.includes("No Account for Team") ||
        errStr.includes("No profiles for") ||
        errStr.includes("provisioning profile")
      ) {
        hint = `sua conta Apple Developer não está logada no Xcode (Xcode > Settings > Accounts) ou não possui perfil para o Team "${teamId}"`;
      } else if (errStr.includes("requires a development team")) {
        hint = "nenhuma equipe de desenvolvimento (Signing Team) válida selecionada";
      }
      return {
        ok: false,
        error: `Falha no xcodebuild do NxN Launcher (${hint}): ${errStr.slice(-300)}`,
      };
    }

    const builtAppPath = path.join(
      derivedDataDir,
      "Build",
      "Products",
      "Release-iphoneos",
      "DmShell.app"
    );
    if (!fs.existsSync(builtAppPath)) {
      return {
        ok: false,
        error: `DmShell.app não encontrado após compilação em ${builtAppPath}`,
      };
    }

    // 2. Install DmShell.app onto the device via devicectl
    AppLogHub.step(
      "build",
      `[NxN Hub] Instalando aplicativo único NxN Launcher no iPhone/iPad via devicectl...`
    );
    try {
      await execFileAsync(
        "/usr/bin/xcrun",
        [
          "devicectl",
          "device",
          "install",
          "app",
          "--device",
          options.deviceId,
          builtAppPath,
        ],
        {
          env: shellEnv,
          timeout: 240_000,
        }
      );
    } catch (err) {
      return {
        ok: false,
        error: `Falha ao instalar NxN Launcher no dispositivo (desbloqueie a tela do aparelho): ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    // 3. Locate RomFS.img and transfer Documents/games/<TitleID> into the NxN Launcher container
    options.onProgress?.({
      phase: "stage",
      stageName: `Enviando dados de "${options.gameTitle}" para o NxN Launcher`,
      stageIndex: 3,
      stageTotal: 3,
    });

    const outputDir =
      options.outputDir || (await NxPathsService.getOutputDirectory());
    const romfsPath = await this.locateRomfsImage({
      titleId: cleanTid,
      gameTitle: options.gameTitle,
      stagingDir,
      outputDir,
      gameDirectory: options.gameDirectory || "",
    });

    if (!romfsPath || !fs.existsSync(romfsPath)) {
      return {
        ok: false,
        error: `NxN Launcher instalado, mas a imagem romfs.img não foi encontrada para ${options.gameTitle} (${cleanTid}).`,
      };
    }

    const romfsStat = await fsp.stat(romfsPath);
    const stageContainerDir = await fsp.mkdtemp(
      path.join(tempDir, "cerberus_hub_stage_")
    );

    try {
      const gameStageDir = path.join(stageContainerDir, "games", cleanTid);
      await fsp.mkdir(gameStageDir, { recursive: true });

      const manifest = {
        id: cleanTid,
        titleId: cleanTid,
        name: options.gameTitle,
        displayVersion: "1.0.0",
        romfsSize: romfsStat.size,
        hasPatch: false,
        hasDLC: false,
        isSwitch2: cleanTid.startsWith("0400"),
        storageLocation: { internalContainer: {} },
        launchSettings: {
          enable60FPS: false,
          renderScale: 1.0,
          enableMetalFX: false,
          enableMetalHUD: false,
        },
        lastPlayedDate: null,
        hasSave: false,
      };
      await fsp.writeFile(
        path.join(gameStageDir, "manifest.json"),
        JSON.stringify(manifest, null, 2),
        "utf8"
      );
      await fsp.writeFile(
        path.join(gameStageDir, "env.txt"),
        `# NxN Launcher Runtime Config\nDM_SYNC_TOKEN=${Date.now()}\n`,
        "utf8"
      );

      const afcBin = await this.resolveBundledOrSystemTool("afcclient");
      const ideviceIdBin = await this.resolveBundledOrSystemTool("idevice_id");
      let usbUdid: string | null = null;
      if (afcBin && ideviceIdBin) {
        usbUdid = await this.resolveHardwareUdid(options.deviceId, ideviceIdBin);
      }

      if (afcBin && usbUdid) {
        AppLogHub.step(
          "build",
          `[NxN Hub] Transferindo manifest.json e romfs.img (${(romfsStat.size / 1024 ** 3).toFixed(2)} GB) via USB AFC...`
        );
        for (const dirPath of [
          "/Documents",
          "/Documents/games",
          `/Documents/games/${cleanTid}`,
        ]) {
          await execFileAsync(
            afcBin,
            [
              "-u",
              usbUdid,
              "--container",
              library.bundleID,
              "--",
              "mkdir",
              dirPath,
            ],
            { timeout: 5000 }
          ).catch(() => {});
        }

        await execFileAsync(
          afcBin,
          [
            "-u",
            usbUdid,
            "--container",
            library.bundleID,
            "--",
            "put",
            "-f",
            path.join(gameStageDir, "manifest.json"),
            `/Documents/games/${cleanTid}/manifest.json`,
          ],
          { timeout: 15_000 }
        );
        await execFileAsync(
          afcBin,
          [
            "-u",
            usbUdid,
            "--container",
            library.bundleID,
            "--",
            "put",
            "-f",
            path.join(gameStageDir, "env.txt"),
            `/Documents/games/${cleanTid}/env.txt`,
          ],
          { timeout: 15_000 }
        );

        const remotePart = `/Documents/games/${cleanTid}/romfs.img.part`;
        const remoteFinal = `/Documents/games/${cleanTid}/romfs.img`;
        await execFileAsync(
          afcBin,
          [
            "-u",
            usbUdid,
            "--container",
            library.bundleID,
            "--",
            "rm",
            remotePart,
          ],
          { timeout: 5000 }
        ).catch(() => {});

        await execFileAsync(
          afcBin,
          [
            "-u",
            usbUdid,
            "--container",
            library.bundleID,
            "--",
            "put",
            "-f",
            romfsPath,
            remotePart,
          ],
          { timeout: 1800_000 }
        );

        await execFileAsync(
          afcBin,
          [
            "-u",
            usbUdid,
            "--container",
            library.bundleID,
            "--",
            "rm",
            remoteFinal,
          ],
          { timeout: 5000 }
        ).catch(() => {});

        await execFileAsync(
          afcBin,
          [
            "-u",
            usbUdid,
            "--container",
            library.bundleID,
            "--",
            "mv",
            remotePart,
            remoteFinal,
          ],
          { timeout: 10_000 }
        );
      } else {
        AppLogHub.step(
          "build",
          `[NxN Hub] Transferindo estrutura e romfs.img via xcrun devicectl...`
        );
        await execFileAsync(
          "/usr/bin/xcrun",
          [
            "devicectl",
            "device",
            "copy",
            "to",
            "--device",
            options.deviceId,
            "--domain-type",
            "appDataContainer",
            "--domain-identifier",
            library.bundleID,
            "--source",
            path.join(stageContainerDir, "games"),
            "--destination",
            "Documents",
          ],
          { timeout: 60_000 }
        );

        await execFileAsync(
          "/usr/bin/xcrun",
          [
            "devicectl",
            "device",
            "copy",
            "to",
            "--device",
            options.deviceId,
            "--domain-type",
            "appDataContainer",
            "--domain-identifier",
            library.bundleID,
            "--source",
            romfsPath,
            "--destination",
            `Documents/games/${cleanTid}`,
          ],
          { timeout: 1800_000 }
        );
      }

      AppLogHub.success(
        "build",
        `[NxN Hub] "${options.gameTitle}" enviado e pronto no aplicativo único NxN Launcher!`
      );
      return { ok: true, outputPath: builtAppPath };
    } catch (err) {
      return {
        ok: false,
        error: `Falha na transferência do RomFS para o NxN Launcher: ${err instanceof Error ? err.message : String(err)}`,
      };
    } finally {
      await fsp
        .rm(stageContainerDir, { recursive: true, force: true })
        .catch(() => {});
    }
  }
}
