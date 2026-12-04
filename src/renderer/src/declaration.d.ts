import type { AchievementsElectronApi } from "../../types/ipc/achievements.ipc.types";
import type { BrowserStreamingElectronApi } from "../../types/ipc/browser-streaming.ipc.types";
import type { CatalogueArtworkElectronApi } from "../../types/ipc/catalogue-artwork.ipc.types";
import type { CloudSaveElectronApi } from "../../types/ipc/cloud-save.ipc.types";
import type { CrossoverMacElectronApi } from "../../types/ipc/crossover-mac.ipc.types";
import type { DownloadsElectronApi } from "../../types/ipc/downloads.ipc.types";
import type { Emulation1ElectronApi } from "../../types/ipc/emulation-1.ipc.types";
import type { Emulation2ElectronApi } from "../../types/ipc/emulation-2.ipc.types";
import type { EpicElectronApi } from "../../types/ipc/epic.ipc.types";
import type { LibraryGames1ElectronApi } from "../../types/ipc/library-games-1.ipc.types";
import type { LibraryGames2ElectronApi } from "../../types/ipc/library-games-2.ipc.types";
import type { LibraryGames3ElectronApi } from "../../types/ipc/library-games-3.ipc.types";
import type { NxnativeElectronApi } from "../../types/ipc/nxnative.ipc.types";
import type { SocialAuthElectronApi } from "../../types/ipc/social-auth.ipc.types";
import type { SteamElectronApi } from "../../types/ipc/steam.ipc.types";
import type { SystemSettingsElectronApi } from "../../types/ipc/system-settings.ipc.types";
import type { MusicElectronApi } from "../../types/ipc/music.ipc.types";

export interface DriveInfo {
  root: string;
  label: string;
  free: number;
  total: number;
}

declare global {
  declare module "*.svg" {
    const content: React.FunctionComponent<React.SVGAttributes<SVGElement>>;
    export default content;
  }
  type MainWindowToast = {
    title: string;
    message?: string;
    type: "success" | "error" | "warning";
    duration?: number;
  };
  type FileExplorerEntry = {
    name: string;
    path: string;
    isDirectory: boolean;
    isFile: boolean;
    extension: string;
    size: number;
  };
  type FileExplorerPathInfo = {
    exists: boolean;
    isDirectory: boolean;
    isFile: boolean;
  };
  interface Window {
    electron: Electron;
  }
  interface Electron extends AchievementsElectronApi, BrowserStreamingElectronApi, CatalogueArtworkElectronApi, CloudSaveElectronApi, CrossoverMacElectronApi, DownloadsElectronApi, Emulation1ElectronApi, Emulation2ElectronApi, EpicElectronApi, LibraryGames1ElectronApi, LibraryGames2ElectronApi, LibraryGames3ElectronApi, NxnativeElectronApi, SocialAuthElectronApi, SteamElectronApi, SystemSettingsElectronApi, MusicElectronApi {}
}
