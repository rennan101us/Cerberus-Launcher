import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { spawn, type ChildProcess } from "node:child_process";
import { AppLogHub } from "@main/services/app-log-hub";
import { CerberusPathsService } from "@main/services/cerberus-paths";
import { NxPathsService } from "./nx-paths";
import { NxKeyCheckService } from "./nx-keycheck-service";
import { NxRepoService } from "./nx-repo-service";
import { formatPortErrorHint, getCurrentShaderChain, isInvalidPortSourcePath, prepareStagingWorkspace, sanitizeFrameworkArtifacts, validateFramework } from "./nx-build-helpers";
import { NxHubServiceLayer6 } from "./hub/nx-hub-layer-6";
import { execFileAsync } from "./hub/nx-hub-shared";
export * from "./hub/nx-hub-shared";

export class NxHubService extends NxHubServiceLayer6 {
  public static async buildAndDeployToHub(options: {
    titleId: string;
    gameTitle: string;
    gameDirectory: string;
    sourceFiles?: string[];
    outputDir: string;
    stagingDir: string;
    deviceId?: string | null;
    teamId?: string | null;
    autoDeployToIos?: boolean;
    allowOtherMetal?: boolean;
    isSwitch2?: boolean;
    isNup?: boolean;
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
      return {
        ok: false,
        error: "Repositório nxnative não encontrado.",
      };
    }

    await NxRepoService.ensurePristineMainState(nxRepo.path);

    if (isInvalidPortSourcePath(options.gameDirectory, { allowIpa: true })) {
      return {
        ok: false,
        error:
          "A origem selecionada (.app/.framework/.apk) não pode ser usada para gerar build iOS. Selecione a ROM (.nsp/.xci/.nup) ou o .ipa original.",
      };
    }

    const cleanTid = (options.titleId || "0100000000000000")
      .trim()
      .toUpperCase();
    const { frameworksDir, projectDir, derivedDataDir } =
      await this.getHubDirectories();
    await fsp.mkdir(frameworksDir, { recursive: true });
    await fsp.mkdir(projectDir, { recursive: true });
    await fsp.mkdir(derivedDataDir, { recursive: true });

    const expectedChain = getCurrentShaderChain(nxRepo.path);
    const targetFwPath = path.join(
      frameworksDir,
      `DmGame${cleanTid}.framework`
    );
    const python = NxPathsService.findBestPython(nxRepo.path);
    const pythonPath = python.path || "/usr/bin/python3";
    const [appSupportDir, nx2aHome, cacheRoot, prodKeys] = await Promise.all([
      NxPathsService.getAppSupportDirectory(),
      NxPathsService.getNx2AndroidHomeDirectory(),
      CerberusPathsService.getCacheRoot(),
      NxKeyCheckService.resolveProdKeys(),
    ]);
    const tempDir = await NxPathsService.getTempDirectory(options.stagingDir);

    const bundledEnv = NxPathsService.getBundledPythonEnv({
      pythonPath,
      nxnativeDir: nxRepo.path,
      stagingDir: options.stagingDir,
      nx2aHome,
      cacheRoot,
    });

    const baseEnv: NodeJS.ProcessEnv = {
      ...bundledEnv,
      DM_UPDATE_PROFILE_TABLES: "1",
      TMP: tempDir,
      TEMP: tempDir,
      NXNATIVE_DATA_DIR: appSupportDir,
    };

    // Step 1: Build, convert from .ipa, or reuse DmGame<TitleID>.framework in MobileHub/Frameworks
    options.onProgress?.({
      phase: "stage",
      stageName: `Preparando framework DmGame${cleanTid}.framework para NxN Launcher Hub`,
      stageIndex: 1,
      stageTotal: options.autoDeployToIos && options.deviceId ? 3 : 2,
    });

    if (fs.existsSync(targetFwPath)) {
      sanitizeFrameworkArtifacts(targetFwPath);
    }
    const cachedFwValidation = validateFramework(targetFwPath, expectedChain);
    const hasValidCachedFramework = cachedFwValidation.valid;
    if (fs.existsSync(targetFwPath) && !hasValidCachedFramework) {
      AppLogHub.warn(
        "build",
        `[NxN Hub] Framework em cache ${path.basename(targetFwPath)} inválido/desatualizado (${cachedFwValidation.reason}); recompilando...`
      );
    }

    // Locate candidate .ipa if gameDirectory points to an .ipa or one exists in outputDir
    const ipaToFwScript = path.join(
      nxRepo.path,
      "dm",
      "ios",
      "tools",
      "ipa_to_framework.py"
    );
    let candidateIpaPath: string | null = null;
    if (
      options.gameDirectory &&
      options.gameDirectory.toLowerCase().endsWith(".ipa") &&
      fs.existsSync(options.gameDirectory)
    ) {
      candidateIpaPath = options.gameDirectory;
    } else if (fs.existsSync(options.outputDir)) {
      const cleanTitle = options.gameTitle.replace(/\[[^\]]+\]/g, "").trim();
      const normTitle = cleanTitle
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      for (const entry of fs.readdirSync(options.outputDir)) {
        if (entry.startsWith("._") || !entry.toLowerCase().endsWith(".ipa")) {
          continue;
        }
        if (entry.toLowerCase() === "nxn launcher.ipa") continue;
        const normEntry = entry
          .slice(0, -4)
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
        if (
          entry.toUpperCase().includes(cleanTid) ||
          (normTitle.length >= 4 &&
            (normEntry === normTitle ||
              normEntry.includes(normTitle) ||
              normTitle.includes(normEntry)))
        ) {
          candidateIpaPath = path.join(options.outputDir, entry);
          break;
        }
      }
    }

    let fwReady = hasValidCachedFramework;

    if (!fwReady && candidateIpaPath && fs.existsSync(ipaToFwScript)) {
      AppLogHub.step(
        "build",
        `[NxN Hub] Convertendo ${path.basename(candidateIpaPath)} para DmGame${cleanTid}.framework via ipa_to_framework.py...`
      );
      try {
        await execFileAsync(
          pythonPath,
          [
            ipaToFwScript,
            candidateIpaPath,
            "--out",
            frameworksDir,
            "--name",
            options.gameTitle,
            "--title-id",
            cleanTid,
          ],
          {
            cwd: nxRepo.path,
            env: baseEnv,
            timeout: 120_000,
          }
        );
        sanitizeFrameworkArtifacts(targetFwPath);
        const convCheck = validateFramework(targetFwPath, expectedChain);
        fwReady = convCheck.valid;
        if (!convCheck.valid) {
          AppLogHub.warn(
            "build",
            `[NxN Hub] Framework convertido do IPA tem chain incompatível (${convCheck.reason}); recompilando pela ROM...`
          );
        }
      } catch (err) {
        AppLogHub.warn(
          "build",
          `[NxN Hub] Conversão rápida ipa_to_framework.py falhou (${err instanceof Error ? err.message : String(err)}); tentando build por origem...`
        );
      }
    }

    let effectiveSourceDir = options.gameDirectory;
    if (
      effectiveSourceDir &&
      path.basename(effectiveSourceDir).toUpperCase() === `${cleanTid}_BUILD`
    ) {
      effectiveSourceDir = path.dirname(effectiveSourceDir);
    }

    const buildScript = path.join(
      nxRepo.path,
      "scripts",
      "build_ipa_from_nsp.py"
    );

    const workspace = !fwReady
      ? prepareStagingWorkspace({
          stagingDir: options.stagingDir,
          gameTitle: options.gameTitle,
          titleId: cleanTid,
          sourcePath: effectiveSourceDir,
          sourceFiles: options.sourceFiles,
        })
      : null;

    const isDump =
      Boolean(options.isSwitch2) ||
      Boolean(options.isNup) ||
      Boolean(workspace?.isDumpOrNup);

    const fwArgs = workspace
      ? [
          buildScript,
          workspace.inputDir,
          "--shell-framework",
          frameworksDir,
          "--work-dir",
          workspace.workDir,
          "--title-id",
          cleanTid,
          "--progress",
          "json",
        ]
      : [];
    if (options.allowOtherMetal !== false && fwArgs.length > 0) {
      fwArgs.push("--allow-other-metal");
    }
    if (!isDump && prodKeys.path && fwArgs.length > 0) {
      fwArgs.push("-k", prodKeys.path);
    }

    let fwLogTail = "";
    const fwBuildResult = fwReady
      ? { ok: true }
      : await new Promise<{ ok: boolean; error?: string }>((resolve) => {
          const child = spawn(pythonPath, fwArgs, {
            cwd: nxRepo.path,
            env: baseEnv,
            stdio: ["ignore", "pipe", "pipe"],
          });
          options.onProcessSpawned?.(child);

          let lastErr = "";
          const handleLine = (rawLine: string, isErr: boolean) => {
            const line = rawLine.trim();
            if (!line) return;
            fwLogTail = `${fwLogTail}\n${line}`.slice(-4000);
            if (line.startsWith("{") && line.endsWith("}")) {
              try {
                const ev = JSON.parse(line) as {
                  ev?: string;
                  name?: string;
                  k?: number;
                  n?: number;
                  step?: string;
                  frac?: number;
                  msg?: string;
                };
                if (ev.ev === "stage") {
                  AppLogHub.step(
                    "build",
                    `[${ev.k || 1}/${ev.n || 1}] ${ev.name || "Processando"}`
                  );
                  options.onProgress?.({
                    phase: "stage",
                    stageName: ev.name || "Compilando Framework",
                    stageIndex: ev.k || 1,
                    stageTotal: ev.n || 1,
                  });
                  return;
                }
                if (ev.ev === "step" && ev.step) {
                  AppLogHub.info("build", `↳ ${ev.step}`);
                  options.onProgress?.({ phase: "step", step: ev.step });
                  return;
                }
                if (ev.ev === "progress") {
                  options.onProgress?.({
                    phase: "progress",
                    fraction: (ev.frac ?? 0) * 0.65,
                  });
                  return;
                }
                if (ev.ev === "say" && ev.msg) {
                  if (ev.msg.startsWith("[RED]")) {
                    lastErr = ev.msg.slice(5).trim();
                  }
                  AppLogHub.info("build", ev.msg);
                  return;
                }
              } catch {
                // plain line
              }
            }
            if (isErr) lastErr = line;
            AppLogHub.append(isErr ? "error" : "info", "build", line);
          };

          readline
            .createInterface({ input: child.stdout })
            .on("line", (l) => handleLine(l, false));
          readline
            .createInterface({ input: child.stderr })
            .on("line", (l) => handleLine(l, true));

          child.on("close", (code) => {
            options.onProcessSpawned?.(null);
            workspace?.cleanup();
            if (code === 0 && fs.existsSync(targetFwPath)) {
              sanitizeFrameworkArtifacts(targetFwPath);
              resolve({ ok: true });
            } else {
              const keyHint = formatPortErrorHint(fwLogTail);
              resolve({
                ok: false,
                error:
                  keyHint ||
                  lastErr ||
                  `Falha ao gerar DmGame${cleanTid}.framework (código ${code})`,
              });
            }
          });
          child.on("error", (err) => {
            options.onProcessSpawned?.(null);
            workspace?.cleanup();
            resolve({ ok: false, error: err.message });
          });
        });

    if (!fwBuildResult.ok) {
      return fwBuildResult;
    }

    // Step 2: Register game in MobileHub/shell.json (keeping all previously ported games!)
    const discoveredTeams = await this.discoverSigningTeams();
    let teamId = options.teamId?.trim() || "";
    if (!teamId || !discoveredTeams.some((t) => t.id === teamId)) {
      if (discoveredTeams.length > 0) {
        teamId = discoveredTeams[0].id;
      } else {
        teamId = teamId || "0000000000";
      }
    }
    const library = await this.registerGameInHub(
      cleanTid,
      options.gameTitle,
      targetFwPath,
      teamId
    );

    AppLogHub.success(
      "build",
      `[NxN Hub] Jogo "${options.gameTitle}" registrado no NxN Launcher Hub (${library.games.length} jogo(s) no App Único).`
    );

    const buildShellScript = path.join(
      nxRepo.path,
      "dm",
      "ios",
      "tools",
      "build_shell.sh"
    );
    const frontendIosPath = path.join(nxRepo.path, "frontend-ios");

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
          `[NxN Hub] Excluindo framework legado/incompatível "${g.name}" (${path.basename(g.framework)}): ${fwCheck.reason}`
        );
      }
    }

    if (validFwPaths.length === 0) {
      return {
        ok: false,
        error: `Nenhum framework compatível com o chain atual (${expectedChain || "atual"}) disponível em ${frameworksDir}.`,
      };
    }

    this.ensureBridgingHeaderPatched(nxRepo.path);

    const hubOutputIpa = path.join(options.outputDir, "NxN Launcher.ipa");
    if (fs.existsSync(hubOutputIpa)) {
      try {
        fs.unlinkSync(hubOutputIpa);
      } catch {
        // ignore
      }
    }

    const shellEnv: NodeJS.ProcessEnv = {
      ...baseEnv,
      SHELL_DIR: projectDir,
      DM_SHELL_FRAMEWORKS: validFwPaths.join("\n"),
      DM_BUNDLE_ID: library.bundleID,
      DM_TEAM_ID: teamId,
      DM_SHELL_NAME: "NxN Launcher",
      DM_SHELL_PACKAGE: frontendIosPath,
      DM_XCODE_DERIVED_DATA: derivedDataDir,
      DM_PACK_IPA: hubOutputIpa,
      FONT_PY: pythonPath,
    };

    // Step 3: Always package the multi-game NxN Launcher.ipa on disk first
    options.onProgress?.({
      phase: "stage",
      stageName: `Empacotando NxN Launcher.ipa com ${validFwPaths.length} jogo(s)`,
      stageIndex: 2,
      stageTotal: options.autoDeployToIos && options.deviceId ? 3 : 2,
    });

    if (fs.existsSync(buildShellScript)) {
      AppLogHub.step(
        "build",
        `[NxN Hub] Compilando e empacotando NxN Launcher.ipa com ${validFwPaths.length} jogo(s)...`
      );
      const packRes = await new Promise<{ ok: boolean; error?: string }>(
        (resolve) => {
          const proc = spawn("/bin/bash", [buildShellScript, "--build"], {
            cwd: nxRepo.path,
            env: shellEnv,
            stdio: ["ignore", "pipe", "pipe"],
          });
          options.onProcessSpawned?.(proc);
          let outText = "";
          const streamChunk = (d: Buffer, isErr: boolean) => {
            const txt = d.toString();
            outText += txt;
            for (const line of txt.split(/\r?\n/)) {
              const trimmed = line.trim();
              if (trimmed) {
                AppLogHub.append(
                  isErr ? "warning" : "info",
                  "build",
                  `[build_shell] ${trimmed}`
                );
              }
            }
          };
          proc.stdout?.on("data", (d: Buffer) => streamChunk(d, false));
          proc.stderr?.on("data", (d: Buffer) => streamChunk(d, true));
          proc.on("close", (code) => {
            options.onProcessSpawned?.(null);
            if (code === 0 && fs.existsSync(hubOutputIpa)) {
              resolve({ ok: true });
            } else {
              resolve({
                ok: false,
                error: `Falha ao empacotar NxN Launcher.ipa: ${outText.slice(-400)}`,
              });
            }
          });
          proc.on("error", (err) => {
            options.onProcessSpawned?.(null);
            resolve({ ok: false, error: err.message });
          });
        }
      );

      if (!packRes.ok) {
        return packRes;
      }
    }

    AppLogHub.success(
      "build",
      `[NxN Hub] Pacote multi-jogos "NxN Launcher.ipa" pronto em: ${hubOutputIpa}`
    );

    // Step 4: If autoDeployToIos with a target device is requested, attempt compile & install DmShell.app + transfer RomFS
    if (options.autoDeployToIos && options.deviceId) {
      AppLogHub.step(
        "build",
        `[NxN Hub] Tentando implantar NxN Launcher no dispositivo ${options.deviceId}...`
      );
      const deployRes = await this.deployRegisteredGameToDevice({
        titleId: cleanTid,
        gameTitle: options.gameTitle,
        gameDirectory: options.gameDirectory,
        stagingDir: options.stagingDir,
        outputDir: options.outputDir,
        deviceId: options.deviceId,
        teamId,
        onProgress: options.onProgress,
        onProcessSpawned: options.onProcessSpawned,
      });

      if (!deployRes.ok) {
        AppLogHub.warn(
          "build",
          `[NxN Hub] Implantação automática no dispositivo ignorada: ${deployRes.error || "Erro de assinatura/comunicação"}.`
        );
        AppLogHub.info(
          "build",
          `[NxN Hub] O pacote "NxN Launcher.ipa" foi gerado com sucesso em ${hubOutputIpa}. Você pode instalá-lo via AltStore, Sideloadly, TrollStore ou Xcode.`
        );
      } else {
        AppLogHub.success(
          "build",
          `[NxN Hub] NxN Launcher e "${options.gameTitle}" implantados com sucesso no seu iPhone/iPad!`
        );
      }
    }

    return { ok: true, outputPath: hubOutputIpa };
  }
}
