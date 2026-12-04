import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { logger } from "../logger";
import { AppLogHub } from "../app-log-hub";
import { CrossOverDetector, DEFAULT_BOTTLE_NAME } from "./crossover-detector";
import { CrossOverProvisioner } from "./crossover-provisioner";
import { reserveInstallerBottle } from "./bottle-installer-process";
import {
  detectRepackInstaller,
  prepareShortInstallerLink,
  removeShortInstallerLink,
} from "./wine-installer-helpers";
import {
  listFitGirlBinArchives,
  patchClsGlobalNamespace,
  patchIniPlaceholders,
  prepareFitGirlPostExtractScripts,
  sanitizeFitGirlDestName,
} from "./wine-native-helpers";
import { parseUnarcProgressPercent } from "@main/helpers/installer-silent-args";

export {
  listFitGirlBinArchives,
  patchClsGlobalNamespace,
  patchIniPlaceholders,
  prepareFitGirlPostExtractScripts,
  sanitizeFitGirlDestName,
} from "./wine-native-helpers";

const WINE_SAFE_ENV_STR =
  "WINEMSYNC=0 WINEESYNC=0 WINED3DMETAL=0 D3DM_MTL4=0 ROSETTA_ADVERTISE_AVX=0 ROSETTA_ENABLE_AVX=0 WINE_LARGE_ADDRESS_AWARE=0 WINEDEBUG=-all";

export interface FitGirlNativeExtractOptions {
  installerPath: string;
  bottleName?: string;
  destRootDir?: string;
  onProgress?: (percent: number) => void;
  onExit: (exitCode: number | null) => void;
  onFallback?: (reason: string) => void;
}

export function resolveInHouseUnarcWorkerPath(): string | null {
  const candidates = [
    ...(app?.isPackaged && process.resourcesPath
      ? [
          path.join(
            process.resourcesPath,
            "archive-extractor",
            "cerberus-unarc-worker.exe"
          ),
        ]
      : []),
    path.resolve(
      process.cwd(),
      "binaries",
      "archive-extractor",
      "cerberus-unarc-worker.exe"
    ),
  ];
  return candidates.find((c) => fs.existsSync(c)) ?? null;
}

export function resolveInnoextractCandidates(): string[] {
  const binName =
    process.platform === "win32" ? "innoextract.exe" : "innoextract";
  const candidates = [
    ...(app?.isPackaged && process.resourcesPath
      ? [path.join(process.resourcesPath, "archive-extractor", binName)]
      : []),
    path.resolve(process.cwd(), "binaries", "archive-extractor", binName),
    "/opt/homebrew/bin/innoextract",
    "/usr/local/bin/innoextract",
    "/usr/bin/innoextract",
  ];
  return Array.from(new Set(candidates)).filter((c) => fs.existsSync(c));
}

export function resolveInnoextractPath(): string | null {
  return resolveInnoextractCandidates()[0] ?? null;
}

export function canUseFitGirlNativeExtractor(installerPath: string): boolean {
  const repackInfo = detectRepackInstaller(installerPath);
  if (!repackInfo.isRepack) return false;
  if (path.basename(installerPath).toLowerCase() !== "setup.exe") return false;
  if (listFitGirlBinArchives(path.dirname(installerPath)).length === 0) {
    return false;
  }
  return Boolean(resolveInHouseUnarcWorkerPath() && resolveInnoextractPath());
}

function runCommandAsync(
  command: string,
  args: string[],
  options: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    onLine?: (line: string) => void;
  }
): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    let output = "";
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    const handleChunk = (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      output += text;
      if (options.onLine) {
        for (const line of text.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed) options.onLine(trimmed);
        }
      }
    };

    child.stdout?.on("data", handleChunk);
    child.stderr?.on("data", handleChunk);
    child.once("error", (err) => {
      resolve({ code: -1, output: `${output}\n${err.message}`.trim() });
    });
    child.once("close", (code) => resolve({ code, output }));
  });
}

function toWineZPath(unixPath: string): string {
  return `Z:${unixPath.replace(/\//g, "\\")}`;
}

export async function runFitGirlNativeExtractor(
  options: FitGirlNativeExtractOptions
): Promise<{ spawned: boolean }> {
  const workerExe = resolveInHouseUnarcWorkerPath();
  const innoextractCandidates = resolveInnoextractCandidates();
  if (!workerExe || innoextractCandidates.length === 0)
    return { spawned: false };

  const sourceDir = path.dirname(options.installerPath);
  const archives = listFitGirlBinArchives(sourceDir);
  if (archives.length === 0) return { spawned: false };

  const bottleName = options.bottleName ?? DEFAULT_BOTTLE_NAME;
  const bottlesDir = await CrossOverDetector.getBottlesDirectory();
  const bottleDir = path.join(bottlesDir, bottleName);
  const releaseBottle = reserveInstallerBottle(bottleDir);

  if (!fs.existsSync(path.join(bottleDir, "cxbottle.conf"))) {
    await CrossOverProvisioner.ensureBottle(bottleName, bottlesDir);
  }

  const wineBin =
    process.platform === "darwin"
      ? CrossOverDetector.getBinaryPath("wine")
      : process.platform === "linux"
        ? "wine"
        : null;

  if (process.platform !== "win32" && !wineBin) {
    releaseBottle();
    return { spawned: false };
  }

  const cleanGameName = sanitizeFitGirlDestName(path.basename(sourceDir));
  const useCustomDest = Boolean(options.destRootDir);
  const destDir = useCustomDest
    ? path.join(options.destRootDir!, cleanGameName)
    : path.join(bottleDir, "drive_c", "Games", cleanGameName);
  const fgTmpDir = path.join(destDir, ".fgtmp");
  fs.mkdirSync(fgTmpDir, { recursive: true });
  options.onProgress?.(0);

  void (async () => {
    let shortLinkPath: string | null = null;
    try {
      AppLogHub.info(
        "crossover",
        `[FitGirlNative] Extraindo setup.exe via innoextract para ${cleanGameName}...`
      );
      const tmpDir = path.join(fgTmpDir, "tmp");
      const unarcDll = path.join(tmpDir, "unarc.dll");
      const arcIni = path.join(tmpDir, "arc.ini");
      let innoOk = false;
      let lastInnoErr = "";

      for (const candidateBin of innoextractCandidates) {
        const innoResult = await runCommandAsync(
          candidateBin,
          ["-e", "-s", "-d", fgTmpDir, options.installerPath],
          { cwd: sourceDir }
        );
        if (
          innoResult.code === 0 &&
          fs.existsSync(unarcDll) &&
          fs.existsSync(arcIni)
        ) {
          innoOk = true;
          break;
        }
        const detail = innoResult.output
          .trim()
          .slice(-240)
          .replace(/\s+/g, " ");
        lastInnoErr = `${path.basename(candidateBin)} code=${innoResult.code}${detail ? `: ${detail}` : ""}`;
        logger.warn(
          `[FitGirlNative] innoextract candidate failed (${candidateBin}): ${lastInnoErr}`
        );
      }

      if (!innoOk) {
        throw new Error(
          `innoextract failed or unarc.dll missing (${lastInnoErr})`
        );
      }

      const shortLink = prepareShortInstallerLink(
        bottleDir,
        sourceDir,
        path.basename(options.installerPath)
      );
      shortLinkPath = shortLink.linkPath;
      const sourceDirWin = shortLink.linkPath
        ? shortLink.windowsWorkingDir
        : toWineZPath(sourceDir);
      const destDirWin = useCustomDest
        ? toWineZPath(destDir)
        : `C:\\Games\\${cleanGameName}`;
      const tmpDirWin = `${destDirWin}\\.fgtmp\\tmp`;

      patchIniPlaceholders(tmpDir, sourceDirWin, tmpDirWin);
      const clsPatched = patchClsGlobalNamespace(tmpDir);
      logger.info(
        `[FitGirlNative] Prepared .fgtmp (clsPatched=${clsPatched}, archives=${archives.length})`
      );

      const wineEnv: NodeJS.ProcessEnv = {
        ...process.env,
        CX_BOTTLE_PATH: bottlesDir,
        WINEDEBUG: "-all",
        WINED3DMETAL: "0",
        WINEMSYNC: "0",
        WINEESYNC: "0",
        ROSETTA_ADVERTISE_AVX: "0",
        ROSETTA_ENABLE_AVX: "0",
      };
      const buildWineArgs = (
        workdirWin: string,
        appWin: string,
        appArgs: string[]
      ) =>
        process.platform === "darwin"
          ? [
              "--bottle",
              bottleName,
              "--workdir",
              workdirWin,
              "--env",
              WINE_SAFE_ENV_STR,
              "--cx-app",
              appWin,
              ...appArgs,
            ]
          : [appWin, ...appArgs];

      for (let i = 0; i < archives.length; i++) {
        const archivePath = archives[i];
        const archiveName = path.basename(archivePath);
        const archiveWin = shortLink.linkPath
          ? `${sourceDirWin}\\${archiveName}`
          : toWineZPath(archivePath);

        AppLogHub.info(
          "crossover",
          `[FitGirlNative] Descompactando ${archiveName} (${i + 1}/${archives.length})...`
        );

        const workerArgs = [
          "--unarc",
          `${tmpDirWin}\\unarc.dll`,
          "--dest",
          destDirWin,
          "--work",
          tmpDirWin,
          "--cfg",
          `${tmpDirWin}\\arc.ini`,
          "--archive",
          archiveWin,
        ];
        const cmd = process.platform === "win32" ? workerExe : wineBin!;
        const cmdArgs =
          process.platform === "win32"
            ? workerArgs
            : buildWineArgs(tmpDirWin, toWineZPath(workerExe), workerArgs);

        const res = await runCommandAsync(cmd, cmdArgs, {
          cwd: tmpDir,
          env: wineEnv,
          onLine: (line) => {
            if (line.startsWith("PROGRESS:") || line.startsWith("ERROR:")) {
              AppLogHub.info("crossover", `[FitGirlNative] ${line}`);
            }
            const arcPct = parseUnarcProgressPercent(line);
            if (arcPct !== null) {
              const overall = Math.min(
                99,
                Math.floor(((i + arcPct / 100) / archives.length) * 99)
              );
              options.onProgress?.(overall);
            }
          },
        });

        if (res.code !== 0) {
          const tail = res.output.trim().slice(-200).replace(/\s+/g, " ");
          throw new Error(
            `cerberus-unarc-worker failed on ${archiveName} (code=${res.code}${tail ? `: ${tail}` : ""})`
          );
        }
      }

      const postExtract = prepareFitGirlPostExtractScripts(destDir, destDirWin);
      if (postExtract) {
        for (const scriptWin of postExtract.scriptsWin) {
          AppLogHub.info(
            "crossover",
            `[FitGirlNative] Executando pós-extração ${path.win32.basename(scriptWin)}...`
          );
          const cmd = process.platform === "win32" ? "cmd.exe" : wineBin!;
          const cmdArgs =
            process.platform === "win32"
              ? ["/c", scriptWin]
              : buildWineArgs(destDirWin, "cmd", ["/c", scriptWin]);
          const postRes = await runCommandAsync(cmd, cmdArgs, {
            cwd: destDir,
            env: wineEnv,
          });
          if (postRes.code !== 0) {
            throw new Error(
              `post-extract ${path.win32.basename(scriptWin)} failed (code=${postRes.code})`
            );
          }
        }
        fs.rmSync(postExtract.workRootDir, { recursive: true, force: true });
      }

      fs.rmSync(fgTmpDir, { recursive: true, force: true });
      AppLogHub.info(
        "crossover",
        `[FitGirlNative] Extração concluída com sucesso em ${destDir}`
      );
      options.onExit(0);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.warn(`[FitGirlNative] Failed, triggering fallback: ${msg}`);
      AppLogHub.info(
        "crossover",
        `[FitGirlNative] Falha (${msg}); alternando para FitGirl Safe Mode.`
      );
      fs.rmSync(fgTmpDir, { recursive: true, force: true });
      if (options.onFallback) {
        options.onFallback(msg);
      } else {
        options.onExit(1);
      }
    } finally {
      removeShortInstallerLink(shortLinkPath);
      releaseBottle();
    }
  })();

  return { spawned: true };
}
