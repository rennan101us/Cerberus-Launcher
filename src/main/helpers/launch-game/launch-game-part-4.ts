import { spawn } from "node:child_process";
import path from "node:path";
import { GameShop, type Game } from "@types";
import { gamesSublevel } from "@main/level";
import { clearCloudSaveLaunchGuard } from "@main/services/cloud-save";
import { WindowManager, logger, launchedGamePids, CrossOverRunner } from "@main/services";
import { watchProcesses } from "@main/services/process-watcher";
import { type ExecutableShortcut } from "../../events/helpers/parse-executable-path";
import { resolveLaunchCommand } from "../resolve-launch-command";
import { isWindowsBatchFile } from "../windows-batch-command";
import type { EpicLaunchParameters } from "@main/services/epic/launch-protocol";
import { EpicSaveFailure } from "@main/services/epic/cloud-save-protocol";
import { launchNatively, isWindowsExecutable } from "./launch-game-part-1";
import { launchWindowsBinaryOnLinux } from "./launch-game-part-2";
import type { LinuxCompatibilityLaunchContext } from "./launch-game-part-1";

export const launchResolvedGame = async (
  gameKey: string,
  shop: GameShop,
  objectId: string,
  parsedPath: string,
  compatibilityContext: LinuxCompatibilityLaunchContext | null,
  launchOptions: string | null | undefined,
  useMangohud: boolean,
  useGamemode: boolean,
  shortcut: ExecutableShortcut | null = null,
  extraArgs?: string[]
) => {
  if (process.platform === "darwin") {
    if (shop === "switch1" || shop === "switch2") {
      const { NxRuntimeConfigService } = await import(
        "@main/services/nxnative/nx-runtime-config-service"
      );
      try {
        const res = await NxRuntimeConfigService.launchSwitchGame(
          shop,
          objectId
        );
        if (!res.ok) {
          throw new Error(res.error || "Falha ao iniciar o jogo Switch.");
        }
        if (res.pid) {
          launchedGamePids.set(gameKey, res.pid);
          setImmediate(() => {
            void watchProcesses();
          });
        }
        return res.pid ?? null;
      } finally {
        WindowManager.closeGameLauncherWindow();
      }
    }

    const isDarwinApp =
      parsedPath.toLowerCase().endsWith(".app") ||
      parsedPath.toLowerCase().includes(".app/contents/macos/");

    if (!isDarwinApp) {
      const game = await gamesSublevel.get(gameKey).catch(() => null);
      const launchPayload: Game = game ?? {
        title: path.basename(parsedPath),
        executablePath: parsedPath,
        shop,
        objectId,
        iconUrl: null,
        libraryHeroImageUrl: null,
        logoImageUrl: null,
        remoteId: null,
        isDeleted: false,
        playTimeInMilliseconds: 0,
        lastTimePlayed: null,
        addedToLibraryAt: new Date(),
        executablePathUpdatedAt: new Date(),
        launchOptions: null,
        favorite: false,
        automaticCloudSync: false,
        hasManuallyUpdatedPlaytime: false,
      };

      let storeExtraArgs = extraArgs ? [...extraArgs] : [];
      let storeExtraEnv: Record<string, string> | undefined;
      let onExit: (() => void) | undefined;

      if (shop === "epic") {
        const { EpicDownloadService } = await import(
          "@main/services/stores/epic-download-service"
        );
        const epicLaunch = await EpicDownloadService.getLaunchParameters(
          objectId
        ).catch(() => null);
        if (epicLaunch) {
          storeExtraArgs = [...epicLaunch.args, ...storeExtraArgs];
          storeExtraEnv = epicLaunch.env;
        }
      } else if (launchPayload?.hasOnlineFix) {
        const donorAppId = launchPayload.onlineFixDonorAppId ?? 480;
        const { SteamSocialService } = await import(
          "@main/services/social/steam-social-service"
        );
        SteamSocialService.setPlayingApp(donorAppId);
        onExit = () => SteamSocialService.setPlayingApp(null);
      } else if (shop === "steam") {
        const steamAppId = Number(objectId);
        if (Number.isFinite(steamAppId) && steamAppId > 0) {
          const { SteamSocialService } = await import(
            "@main/services/social/steam-social-service"
          );
          SteamSocialService.setPlayingApp(steamAppId);
          onExit = () => SteamSocialService.setPlayingApp(null);
        }
      }

      const { resolveAutoMacOSPreset } = await import(
        "@main/services/crossover/macos-auto-preset"
      );
      const resolvedMacOSCompatibility = await resolveAutoMacOSPreset(
        launchPayload
      );

      const pid = await CrossOverRunner.launchGame(
        {
          ...launchPayload,
          executablePath: parsedPath,
          macOSCompatibility:
            resolvedMacOSCompatibility ?? launchPayload.macOSCompatibility,
        },
        launchOptions,
        {
          args: storeExtraArgs.length > 0 ? storeExtraArgs : undefined,
          env: storeExtraEnv,
          onExit,
        }
      );
      if (pid !== null) {
        launchedGamePids.set(gameKey, pid);
        setImmediate(() => {
          void watchProcesses().catch((error) => {
            logger.error("[launchGame] watchProcesses failed", error);
          });
        });
      }
      return pid;
    }
  }

  if (process.platform !== "linux") {
    return launchNatively(
      parsedPath,
      launchOptions,
      useMangohud,
      useGamemode,
      shortcut
    );
  }

  if (isWindowsExecutable(parsedPath)) {
    if (!compatibilityContext) {
      clearCloudSaveLaunchGuard(objectId, shop);
      return null;
    }

    const launched = await launchWindowsBinaryOnLinux(
      gameKey,
      objectId,
      parsedPath,
      compatibilityContext,
      launchOptions,
      useMangohud,
      useGamemode
    );
    if (launched) return null;
    clearCloudSaveLaunchGuard(objectId, shop);
  }

  const pid = launchNatively(
    parsedPath,
    launchOptions,
    useMangohud,
    useGamemode
  );
  if (pid !== null) launchedGamePids.set(gameKey, pid);
  return pid;
};

export const launchAuthenticatedEpicGame = (
  parameters: EpicLaunchParameters,
  launchOptions?: string | null
): Promise<number> => {
  const resolved = resolveLaunchCommand({
    baseCommand: parameters.executable,
    baseArgs: parameters.args,
    launchOptions,
  });
  if (isWindowsBatchFile(resolved.command))
    return Promise.reject(new EpicSaveFailure("invalid-path"));
  return new Promise((resolve, reject) => {
    const child = spawn(resolved.command, resolved.args, {
      shell: false,
      detached: true,
      stdio: "ignore",
      cwd: parameters.workingDirectory,
      env: { ...process.env, ...parameters.environment, ...resolved.env },
    });
    child.once("spawn", () => {
      child.unref();
      if (child.pid) resolve(child.pid);
      else reject(new EpicSaveFailure("process-failed"));
    });
    // Never serialize the spawn error: it includes authentication arguments.
    child.once("error", () => reject(new EpicSaveFailure("process-failed")));
  });
};
