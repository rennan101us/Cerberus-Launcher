import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { spawn } from "node:child_process";
import type { NxBuildJobEvent, NxPortBuildOptions } from "@types";
import { AppLogHub } from "@main/services/app-log-hub";
import { CerberusPathsService } from "@main/services/cerberus-paths";
import { NxPathsService } from "../nx-paths";
import { NxScannerService } from "../nx-scanner-service";
import { NxKeyCheckService } from "../nx-keycheck-service";
import { NxHubService } from "../nx-hub-service";
import { NxRepoService } from "../nx-repo-service";
import {
  checkAndroidProfileSupport,
  ensureOotEngine,
  ensureConcurrentShaderCompilePatch,
  ensureUeCvarBufferPatch,
  findAndroidNdkDirectory,
  findGeneratedApk,
  formatPortErrorHint,
  isInvalidPortSourcePath,
  prepareStagingWorkspace,
  sanitizeOutputAppName,
} from "../nx-build-helpers";
import { NxBuildServiceLayer2 } from "./nx-build-layer-2";
import { execFileAsync } from "./nx-build-shared";

export class NxBuildServiceLayer3 extends NxBuildServiceLayer2 {
  public static async startBuild(
    options: NxPortBuildOptions
  ): Promise<{ ok: boolean; jobId?: string; error?: string }> {
    if (this.activeProcess) {
      return {
        ok: false,
        error: "Já existe um processo de port em andamento.",
      };
    }

    const nxRepo = await NxPathsService.resolveNxnativePath();
    if (!nxRepo.isValid) {
      return {
        ok: false,
        error:
          "Repositório nxnative não encontrado. Configure em Ajustes > Switch 1 & 2.",
      };
    }

    await NxRepoService.ensurePristineMainState(nxRepo.path);

    if (
      isInvalidPortSourcePath(options.gameDirectory, {
        allowIpa: options.platform === "ios",
      })
    ) {
      return {
        ok: false,
        error:
          "A origem selecionada já é um pacote portado (.app/.framework/.apk). Selecione o arquivo ROM original (.nsp, .nsz, .xci, .nup) ou sua pasta.",
      };
    }

    const scriptRel =
      options.platform === "android"
        ? path.join("scripts", "port_android.py")
        : path.join("scripts", "build_ipa_from_nsp.py");

    const [
      outputDir,
      stagingDir,
      appSupportDir,
      nx2aHome,
      cacheRoot,
      prodKeys,
      nx2aRepo,
    ] = await Promise.all([
      options.customOutputFolder?.trim()
        ? Promise.resolve(path.resolve(options.customOutputFolder.trim()))
        : NxPathsService.getOutputDirectory(),
      options.stagingWorkDirectory?.trim()
        ? Promise.resolve(path.resolve(options.stagingWorkDirectory.trim()))
        : NxPathsService.getStagingDirectory(),
      NxPathsService.getAppSupportDirectory(),
      NxPathsService.getNx2AndroidHomeDirectory(),
      CerberusPathsService.getCacheRoot(),
      NxKeyCheckService.resolveProdKeys(),
      options.platform === "android"
        ? NxPathsService.resolveNx2AndroidPath(nxRepo.path)
        : Promise.resolve({ path: "", isValid: true }),
    ]);

    const isOot =
      options.titleId?.toUpperCase() === "0400486024DEC000" ||
      options.gameTitle.toLowerCase().includes("ocarina");

    let activeRepoPath = nxRepo.path;
    let usingDedicatedOotEngine = false;
    if (options.platform === "macApp" && isOot) {
      const ootEngine = await ensureOotEngine(cacheRoot);
      if (ootEngine.ok) {
        activeRepoPath = ootEngine.path;
        usingDedicatedOotEngine = true;
        AppLogHub.success(
          "build",
          "[Cerberus NX Engine] Usando engine dedicada (nxnative + MetalFX + L10 + Texture Memory Saver) para Zelda: Ocarina of Time."
        );
      }
    }

    const scriptPath = path.join(activeRepoPath, scriptRel);
    if (!fs.existsSync(scriptPath)) {
      return {
        ok: false,
        error: `Script de build não encontrado: ${scriptPath}`,
      };
    }

    const python = NxPathsService.findBestPython(activeRepoPath);
    const pythonPath = python.path || "/usr/bin/python3";

    fs.mkdirSync(outputDir, { recursive: true });
    fs.mkdirSync(stagingDir, { recursive: true });

    const hw = NxPathsService.getHardwareInfo();
    const resolvedNdk =
      options.platform === "android" ? findAndroidNdkDirectory(nx2aHome) : null;

    if (options.platform === "android") {
      if (!nx2aRepo.isValid) {
        return {
          ok: false,
          error:
            "Repositório nx2android não encontrado. Sincronize nas dependências Android antes de portar.",
        };
      }
      if (!python.hasAndroidModules) {
        return {
          ok: false,
          error:
            "Módulos Python 'pillow' (PIL) e 'pyyaml' ausentes para nx2android. Clique em Instalar Dependências Android/Python acima.",
        };
      }
      if (!resolvedNdk) {
        return {
          ok: false,
          error:
            "Android NDK não encontrado. Clique em Instalar Dependências Android para baixar automaticamente no cache da Cerberus.",
        };
      }
    }

    // Apply OoT patches if targeting Zelda OoT (0400486024DEC000) without dedicated OoT engine
    if (options.platform !== "android" && isOot && !usingDedicatedOotEngine) {
      const ootScript = path.join(
        activeRepoPath,
        "scripts",
        "apply_oot_patches.py"
      );
      if (fs.existsSync(ootScript)) {
        try {
          await execFileAsync(pythonPath, [ootScript, "--apply", "--soft"], {
            cwd: nxRepo.path,
            timeout: 10000,
            encoding: "utf8",
          });
          AppLogHub.success(
            "build",
            "[OoT Patch] Patches isolados do Zelda OoT aplicados."
          );
        } catch (err) {
          AppLogHub.warn(
            "build",
            `[OoT Patch] Aviso ao aplicar patches: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    }

    // Orbitals (040032B023CA4000 / 040004F027560000): disabled by default to follow clean upstream seedds/nxnative profile.
    // Opt-in only when options.applyOrbitalsPatches === true.
    const isOrbitals =
      options.titleId?.toUpperCase() === "040032B023CA4000" ||
      options.titleId?.toUpperCase() === "040004F027560000" ||
      options.gameTitle.toLowerCase().includes("orbitals");
    if (options.platform !== "android" && isOrbitals) {
      if (options.applyOrbitalsPatches) {
        const orbitalsScript = path.join(
          nxRepo.path,
          "scripts",
          "apply_orbitals_patches.py"
        );
        if (fs.existsSync(orbitalsScript)) {
          try {
            await execFileAsync(
              pythonPath,
              [orbitalsScript, "--apply", "--soft"],
              {
                cwd: nxRepo.path,
                timeout: 10000,
                encoding: "utf8",
              }
            );
            AppLogHub.success(
              "build",
              "[Orbitals Patch] Patches isolados do Orbitals aplicados (opt-in)."
            );
          } catch (err) {
            AppLogHub.warn(
              "build",
              `[Orbitals Patch] Aviso ao aplicar patches: ${err instanceof Error ? err.message : String(err)}`
            );
          }
        }
      } else {
        AppLogHub.info(
          "build",
          "[Orbitals] Usando perfil limpo do upstream seedds/nxnative (patches experimentais desativados por padrão)."
        );
      }
    }

    // Warn if the local nxnative clone does not yet have an official profile for this Title ID
    if (options.platform !== "android" && options.titleId?.trim()) {
      const cleanTid = options.titleId.trim().toUpperCase();
      const profileDir = path.join(activeRepoPath, "dm", "games", cleanTid);
      if (!fs.existsSync(profileDir)) {
        AppLogHub.warn(
          "build",
          `[nxnative] Perfil oficial para ${cleanTid} não encontrado em dm/games/${cleanTid}. Caso o build falhe, sincronize o upstream seedds/nxnative nos Ajustes.`
        );
      }
    }

    // Apply NX2Apple general optimization (patch 0077): maximize concurrent Metal shader compilation on macOS 13.3+
    if (options.platform !== "android") {
      const { patchedFiles } =
        ensureConcurrentShaderCompilePatch(activeRepoPath);
      if (patchedFiles.length > 0) {
        AppLogHub.info(
          "build",
          `[Metal Opt] Compilação concorrente máxima de shaders ativada (DM_MTL_MAX_CONCURRENT_COMPILE) em: ${patchedFiles.join(", ")}`
        );
      }
      const { patched: cvarPatched } = ensureUeCvarBufferPatch(activeRepoPath);
      if (cvarPatched) {
        AppLogHub.info(
          "build",
          "[UE_CVAR Fix] Buffer ue_cvar em dm/host/dm.h expandido (name[64], ue_cvar[32]) para evitar crash com CVars longas (ex: Orbitals)."
        );
      }
    }

    const jobId = crypto.randomUUID();
    this.isCancelled = false;

    const baseEv: NxBuildJobEvent = {
      jobId,
      objectId: options.objectId,
      shop: options.shop,
      gameTitle: options.gameTitle,
      platform: options.platform,
      phase: "start",
      fraction: 0,
    };
    this.emitEvent(baseEv);

    if (options.platform === "ios") {
      void (async () => {
        try {
          const res = await NxHubService.buildAndDeployToHub({
            titleId: options.titleId || options.objectId,
            gameTitle: options.gameTitle,
            gameDirectory: options.gameDirectory,
            sourceFiles: options.sourceFiles,
            outputDir,
            stagingDir,
            deviceId: options.iosDeviceId,
            teamId: options.iosSigningTeamId,
            autoDeployToIos: options.autoDeployToIos,
            allowOtherMetal: options.allowOtherMetal,
            isSwitch2: options.isSwitch2,
            isNup: options.isNup,
            onProcessSpawned: (proc) => {
              this.activeProcess = proc;
            },
            onProgress: (ev) => {
              this.emitEvent({
                ...baseEv,
                ...ev,
              });
            },
          });

          this.activeProcess = null;
          if (this.isCancelled) {
            this.emitEvent({
              ...baseEv,
              phase: "cancelled",
              error: "Build cancelado pelo usuário.",
            });
            return;
          }

          if (res.ok) {
            await NxScannerService.scanAndSyncToLibrary();
            this.emitEvent({
              ...baseEv,
              phase: "done",
              fraction: 1,
              outputPath: res.outputPath || outputDir,
            });
          } else {
            this.emitEvent({
              ...baseEv,
              phase: "error",
              error: res.error || "Falha ao portar para o NxN Launcher Hub.",
            });
          }
        } catch (err) {
          this.activeProcess = null;
          this.emitEvent({
            ...baseEv,
            phase: "error",
            error: err instanceof Error ? err.message : String(err),
          });
        }
      })();

      return { ok: true, jobId };
    }

    const workspace = prepareStagingWorkspace({
      stagingDir,
      gameTitle: options.appName?.trim() || options.gameTitle,
      titleId: options.titleId,
      sourcePath: options.gameDirectory,
      sourceFiles: options.sourceFiles,
    });

    const isDump =
      Boolean(options.isSwitch2) ||
      Boolean(options.isNup) ||
      workspace.isDumpOrNup;

    const cleanName = sanitizeOutputAppName(
      options.appName?.trim() || options.gameTitle
    );

    const args: string[] = [
      scriptPath,
      workspace.inputDir,
      "--progress",
      "json",
    ];
    if (!isDump && prodKeys.path) {
      args.push("-k", prodKeys.path);
    }

    let expectedOutPath: string | undefined;
    const androidWorkDirToInspect = workspace.inputDir;

    if (options.platform === "android") {
      args.push("-o", outputDir, "--jobs", String(hw.coreCount || 8));
      if (cleanName) args.push("--app-name", cleanName);
      if (options.language && options.language !== "auto") {
        args.push("-l", options.language);
      }
      if (options.showFps) args.push("--fps60");

      const support = checkAndroidProfileSupport(
        nx2aRepo.path,
        options.titleId
      );
      const useExperimental =
        Boolean(options.androidExperimental) || !support.supported;
      if (useExperimental) {
        args.push("--experimental");
        if (!options.androidExperimental && !support.supported) {
          AppLogHub.info(
            "nx2android",
            `Jogo (${options.titleId || cleanName}) sem perfil oficial no android.tsv — habilitando automaticamente --experimental.`
          );
        }
      }
    } else {
      args.push("--platform", "mac-app", "--work-dir", workspace.workDir);
      if (options.titleId?.trim()) {
        args.push("--title-id", options.titleId.trim().toUpperCase());
      }
      expectedOutPath = path.join(outputDir, `${cleanName}.app`);
      args.push("-o", expectedOutPath);

      if (cleanName) args.push("--app-name", cleanName);
      if (options.bundleId?.trim())
        args.push("--bundle-id", options.bundleId.trim());
      if (options.language && options.language !== "auto") {
        args.push("-l", options.language);
      }
      args.push(options.showFps ? "--show-fps" : "--no-show-fps");
      args.push("--keep-extracted");

      if (options.surveyOnly) args.push("--survey-only");
      if (options.allowOtherMetal) args.push("--allow-other-metal");
    }

    AppLogHub.step(
      "build",
      `Iniciando port de "${options.gameTitle}" (${options.platform}): ${pythonPath} ${args.join(" ")}`
    );

    const bundledEnv = NxPathsService.getBundledPythonEnv({
      pythonPath,
      nxnativeDir: activeRepoPath,
      stagingDir,
      nx2aHome,
      cacheRoot,
    });

    const env: NodeJS.ProcessEnv = {
      ...bundledEnv,
      DM_UPDATE_PROFILE_TABLES: "1",
      DM_MTL_MAX_CONCURRENT_COMPILE: "1",
      TMP: workspace.tempDir,
      TEMP: workspace.tempDir,
      NXNATIVE_DATA_DIR: appSupportDir,
      ...(resolvedNdk ? { ANDROID_NDK_HOME: resolvedNdk } : {}),
    };

    const child = spawn(pythonPath, args, {
      cwd: activeRepoPath,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.activeProcess = child;

    let lastError = "";
    let fullErrorTail = "";
    const handleLine = (rawLine: string, isErr: boolean) => {
      const line = rawLine.trim();
      if (!line) return;
      fullErrorTail = `${fullErrorTail}\n${line}`.slice(-4000);

      if (line.startsWith("{") && line.endsWith("}")) {
        try {
          const ev = JSON.parse(line) as {
            ev?: string;
            name?: string;
            k?: number;
            n?: number;
            step?: string;
            frac?: number;
            done?: number;
            total?: number;
            eta?: number;
            ok?: boolean;
            summary?: string;
            msg?: string;
          };

          if (ev.ev === "stage") {
            const stageName = ev.name || "Processando";
            const k = ev.k || 1;
            const n = ev.n || 1;
            AppLogHub.step("build", `[${k}/${n}] ${stageName}`);
            this.emitEvent({
              ...baseEv,
              phase: "stage",
              stageName,
              stageIndex: k,
              stageTotal: n,
            });
            return;
          }
          if (ev.ev === "step" && ev.step) {
            AppLogHub.info("build", `↳ ${ev.step}`);
            this.emitEvent({
              ...baseEv,
              phase: "step",
              step: ev.step,
            });
            return;
          }
          if (ev.ev === "progress") {
            this.emitEvent({
              ...baseEv,
              phase: "progress",
              fraction: ev.frac ?? 0,
              doneBytes: ev.done,
              totalBytes: ev.total,
              etaSeconds: ev.eta,
            });
            return;
          }
          if (ev.ev === "stage_end") {
            const ok = ev.ok ?? true;
            AppLogHub.append(
              ok ? "success" : "error",
              "build",
              `${ok ? "[OK]" : "[FAIL]"} ${ev.name || ""} ${ev.summary || ""}`
            );
            return;
          }
          if (ev.ev === "say" && ev.msg) {
            const isRed = ev.msg.startsWith("[RED]");
            if (isRed) lastError = ev.msg.slice(5).trim();
            AppLogHub.append(isRed ? "error" : "info", "build", ev.msg);
            return;
          }
        } catch {
          // treat as plain log line
        }
      }

      if (isErr) lastError = line;
      AppLogHub.append(isErr ? "error" : "info", "build", line);
    };

    const rlOut = readline.createInterface({ input: child.stdout });
    const rlErr = readline.createInterface({ input: child.stderr });
    rlOut.on("line", (l) => handleLine(l, false));
    rlErr.on("line", (l) => handleLine(l, true));

    child.on("close", async (code) => {
      this.activeProcess = null;
      workspace.cleanup();
      if (this.isCancelled) {
        AppLogHub.warn(
          "build",
          `Port de "${options.gameTitle}" cancelado pelo usuário.`
        );
        this.emitEvent({
          ...baseEv,
          phase: "cancelled",
          error: "Build cancelado pelo usuário.",
        });
        return;
      }

      if (code === 0) {
        let finalPath =
          expectedOutPath && fs.existsSync(expectedOutPath)
            ? expectedOutPath
            : outputDir;

        if (options.platform === "android") {
          const producedApk = findGeneratedApk([
            outputDir,
            androidWorkDirToInspect,
            workspace.workDir,
          ]);
          if (producedApk) {
            finalPath = producedApk;
          }
        }

        AppLogHub.success(
          "build",
          `Port de "${options.gameTitle}" concluído com sucesso em ${finalPath}`
        );
        await NxScannerService.scanAndSyncToLibrary();
        this.emitEvent({
          ...baseEv,
          phase: "done",
          fraction: 1,
          outputPath: finalPath,
        });
      } else {
        const keyHint = formatPortErrorHint(fullErrorTail);
        const errMsg =
          keyHint ||
          lastError ||
          `O processo de port terminou com código ${code}. Verifique a aba Logs.`;
        AppLogHub.error("build", errMsg);
        this.emitEvent({
          ...baseEv,
          phase: "error",
          error: errMsg,
        });
      }
    });

    child.on("error", (err) => {
      this.activeProcess = null;
      workspace.cleanup();
      AppLogHub.error(
        "build",
        `Erro ao iniciar processo de port: ${err.message}`
      );
      this.emitEvent({
        ...baseEv,
        phase: "error",
        error: err.message,
      });
    });

    return { ok: true, jobId };
  }
}
