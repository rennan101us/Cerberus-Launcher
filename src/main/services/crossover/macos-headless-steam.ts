import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import type {
  SteamBridgeInstallProgress,
  SteamBridgeStatus,
  SteamPendingUpdateInfo,
} from "@types";

const execFileAsync = promisify(execFile);

const STEAM_MAC_DMG_URL =
  "https://cdn.akamai.steamstatic.com/client/installer/steam.dmg";

// Steam ACF StateFlags bitmask
const STATE_UPDATE_REQUIRED = 2;
const STATE_UPDATE_RUNNING = 256;
const STATE_UPDATE_STARTED = 1024;

export const getHeadlessSteamRoot = (): string => {
  const customRoot = process.env.CERBERUS_CACHE_ROOT;
  if (customRoot) return path.join(customRoot, "runtime");
  return path.join(os.homedir(), "Cerberus_Cache", "runtime");
};

export const getHeadlessSteamAppPath = (): string =>
  path.join(getHeadlessSteamRoot(), "Steam.app");

export const getDefaultSteamAppsDir = (): string =>
  path.join(
    os.homedir(),
    "Library",
    "Application Support",
    "Steam",
    "steamapps"
  );

export const resolveEmbeddedShimPath = (
  ...segments: string[]
): string | null => {
  const candidates = [
    path.join(process.resourcesPath ?? "", "macos", "shims", ...segments),
    path.join(process.cwd(), "resources", "macos", "shims", ...segments),
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? null;
};

/**
 * Pure parser for Steam appmanifest_<appId>.acf files.
 * Extracts StateFlags, BytesDownloaded, BytesToDownload and update/download status.
 */
export const parseSteamAppManifest = (
  content: string
): SteamPendingUpdateInfo | null => {
  const extract = (key: string): string | null => {
    const match = content.match(new RegExp(`"${key}"\\s+"([^"]*)"`, "i"));
    return match ? match[1] : null;
  };

  const appId = extract("appid");
  if (!appId) return null;

  const name = extract("name") ?? undefined;
  const stateFlags = Number.parseInt(extract("StateFlags") ?? "0", 10) || 0;
  const bytesDownloaded =
    Number.parseInt(extract("BytesDownloaded") ?? "0", 10) || 0;
  const bytesToDownload =
    Number.parseInt(extract("BytesToDownload") ?? "0", 10) || 0;

  const updateRequired = (stateFlags & STATE_UPDATE_REQUIRED) !== 0;
  const downloading =
    (stateFlags & (STATE_UPDATE_RUNNING | STATE_UPDATE_STARTED)) !== 0 ||
    (bytesToDownload > 0 && bytesDownloaded < bytesToDownload);

  const progressPercent =
    bytesToDownload > 0
      ? Math.min(100, Math.round((bytesDownloaded / bytesToDownload) * 100))
      : updateRequired
        ? 0
        : 100;

  return {
    appId,
    name,
    stateFlags,
    bytesDownloaded,
    bytesToDownload,
    updateRequired,
    downloading,
    progressPercent,
  };
};

export const getPendingSteamUpdates = (
  steamAppsDir = getDefaultSteamAppsDir()
): SteamPendingUpdateInfo[] => {
  if (!fs.existsSync(steamAppsDir)) return [];

  const results: SteamPendingUpdateInfo[] = [];
  const entries = fs.readdirSync(steamAppsDir);

  for (const entry of entries) {
    if (!entry.startsWith("appmanifest_") || !entry.endsWith(".acf")) continue;
    try {
      const raw = fs.readFileSync(path.join(steamAppsDir, entry), "utf8");
      const parsed = parseSteamAppManifest(raw);
      if (parsed && (parsed.updateRequired || parsed.downloading)) {
        results.push(parsed);
      }
    } catch {
      // Ignore unreadable/partial manifests being written by Steam
    }
  }

  return results;
};

export class MacOSHeadlessSteamService {
  public static getStatus(): SteamBridgeStatus {
    const steamAppPath = getHeadlessSteamAppPath();
    const installed = fs.existsSync(steamAppPath);
    const infoPlistPath = path.join(steamAppPath, "Contents", "Info.plist");
    const injectedDylib = path.join(
      steamAppPath,
      "Contents",
      "MacOS",
      "notproton.dylib"
    );

    let plistHasBridge = false;
    if (fs.existsSync(infoPlistPath)) {
      try {
        const plistRaw = fs.readFileSync(infoPlistPath, "utf8");
        plistHasBridge =
          plistRaw.includes("LSUIElement") &&
          (plistRaw.includes("notproton.dylib") ||
            !resolveEmbeddedShimPath("steam-bridge", "notproton.dylib"));
      } catch {
        plistHasBridge = false;
      }
    }

    const patched =
      installed && (fs.existsSync(injectedDylib) || plistHasBridge);
    const steamAppsDir = getDefaultSteamAppsDir();
    const overlayShimAvailable = Boolean(
      resolveEmbeddedShimPath("overlay_shim.dylib")
    );
    const fexAvailable = fs.existsSync(
      "/Applications/CrossOver Preview.app/Contents/SharedSupport/CrossOver/bin/wine"
    );

    return {
      installed,
      patched,
      runningSilent: false,
      needsRepatch: installed && !patched,
      steamAppPath: installed ? steamAppPath : null,
      steamAppsDir: fs.existsSync(steamAppsDir) ? steamAppsDir : null,
      overlayShimAvailable,
      fexAvailable,
    };
  }

  public static async provisionHeadlessSteam(
    onProgress?: (p: SteamBridgeInstallProgress) => void
  ): Promise<SteamBridgeStatus> {
    if (process.platform !== "darwin") {
      return this.getStatus();
    }

    const emit = (p: SteamBridgeInstallProgress) => onProgress?.(p);

    try {
      emit({
        phase: "checking",
        progress: 5,
        message: "Verificando runtime Steam isolado...",
      });

      const runtimeRoot = getHeadlessSteamRoot();
      const steamAppPath = getHeadlessSteamAppPath();
      fs.mkdirSync(runtimeRoot, { recursive: true });

      if (!fs.existsSync(steamAppPath)) {
        const tmpDir = path.join(runtimeRoot, "..", "tmp");
        fs.mkdirSync(tmpDir, { recursive: true });
        const dmgPath = path.join(tmpDir, "steam_headless.dmg");

        emit({
          phase: "downloading_steam",
          progress: 20,
          message: "Baixando Steam macOS oficial em segundo plano...",
        });

        const { net } = await import("electron");
        const response = await net.fetch(STEAM_MAC_DMG_URL);
        if (!response.ok) {
          throw new Error(
            `Falha ao baixar steam.dmg (HTTP ${response.status})`
          );
        }
        const buf = Buffer.from(await response.arrayBuffer());
        fs.writeFileSync(dmgPath, buf);

        emit({
          phase: "extracting_steam",
          progress: 55,
          message: "Extraindo Steam isolada para Cerberus_Cache/runtime...",
        });

        const mountPoint = path.join(tmpDir, "steam_mnt");
        fs.mkdirSync(mountPoint, { recursive: true });
        await execFileAsync("hdiutil", [
          "attach",
          dmgPath,
          "-nobrowse",
          "-quiet",
          "-mountpoint",
          mountPoint,
        ]);

        try {
          const sourceApp = path.join(mountPoint, "Steam.app");
          if (!fs.existsSync(sourceApp)) {
            throw new Error("Steam.app não encontrado dentro do steam.dmg");
          }
          await execFileAsync("ditto", [sourceApp, steamAppPath]);
        } finally {
          await execFileAsync("hdiutil", [
            "detach",
            mountPoint,
            "-quiet",
          ]).catch(() => {});
          fs.rmSync(dmgPath, { force: true });
        }
      }

      emit({
        phase: "patching_steam",
        progress: 80,
        message:
          "Configurando modo invisível (LSUIElement) e shims embutidos...",
      });

      await this.applyHeadlessPatch(steamAppPath);

      emit({
        phase: "starting_silent",
        progress: 92,
        message: "Iniciando daemon Steam silencioso...",
      });

      this.ensureRunningSilent();

      emit({ phase: "done", progress: 100, message: "Steam headless pronta!" });
      return this.getStatus();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      emit({ phase: "error", progress: 0, error: message });
      throw err;
    }
  }

  public static async applyHeadlessPatch(steamAppPath: string): Promise<void> {
    const plistPath = path.join(steamAppPath, "Contents", "Info.plist");
    const plistBuddy = "/usr/libexec/PlistBuddy";

    // Hide from macOS Dock and App Switcher (Cmd+Tab)
    await execFileAsync(plistBuddy, [
      "-c",
      "Delete :LSUIElement",
      plistPath,
    ]).catch(() => {});
    await execFileAsync(plistBuddy, [
      "-c",
      "Add :LSUIElement bool true",
      plistPath,
    ]);

    // Inject embedded notproton.dylib if bundled in resources/macos/shims/steam-bridge/
    const embeddedNotProton = resolveEmbeddedShimPath(
      "steam-bridge",
      "notproton.dylib"
    );
    if (embeddedNotProton) {
      const targetDylib = path.join(
        steamAppPath,
        "Contents",
        "MacOS",
        "notproton.dylib"
      );
      fs.copyFileSync(embeddedNotProton, targetDylib);
      await execFileAsync(plistBuddy, [
        "-c",
        "Add :LSEnvironment dict",
        plistPath,
      ]).catch(() => {});
      await execFileAsync(plistBuddy, [
        "-c",
        "Delete :LSEnvironment:DYLD_INSERT_LIBRARIES",
        plistPath,
      ]).catch(() => {});
      await execFileAsync(plistBuddy, [
        "-c",
        `Add :LSEnvironment:DYLD_INSERT_LIBRARIES string ${targetDylib}`,
        plistPath,
      ]);
    }

    // Ad-hoc re-sign modified isolated Steam.app
    await execFileAsync("codesign", [
      "--force",
      "--deep",
      "--sign",
      "-",
      steamAppPath,
    ]).catch(() => {});
  }

  public static ensureRunningSilent(): void {
    const steamAppPath = getHeadlessSteamAppPath();
    const binPath = path.join(steamAppPath, "Contents", "MacOS", "steam_osx");
    if (!fs.existsSync(binPath)) return;

    const child = spawn(binPath, ["-silent", "-no-browser", "-nofriendsui"], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
  }

  public static triggerGameUpdateOrInstall(steamAppId: string): boolean {
    if (process.platform !== "darwin") return false;
    this.ensureRunningSilent();
    const child = spawn("open", [`steam://install/${steamAppId}`], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
    return true;
  }

  /**
   * Ideal Cerberus macOS routing rule:
   * - Native macOS .app -> native execution
   * - Steam Windows-only game + patched headless Steam -> Steam Play via NotProton (CrossOver backend)
   * - Otherwise / fallback -> direct CrossOverRunner
   */
  public static shouldRouteViaHeadlessSteam(
    shop: string,
    executablePath?: string | null
  ): boolean {
    if (process.platform !== "darwin" || shop !== "steam") return false;
    if (executablePath && executablePath.toLowerCase().endsWith(".app")) {
      return false;
    }
    const status = this.getStatus();
    return status.installed && status.patched;
  }
}
