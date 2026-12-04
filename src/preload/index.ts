// See the Electron documentation for details on how to use preload scripts:
// https://www.electronjs.org/docs/latest/tutorial/process-model#preload-scripts
import { contextBridge } from "electron";
import { fixesApi } from "./apis/fixes-api";
import { remotePlayApi } from "./apis/remote-play-api";
import { agentApi } from "./apis/agent-api";
import { fileExplorerApi } from "./apis/file-explorer-api";
import { achievementsApi } from "./apis/achievements-api";
import { browserStreamingApi } from "./apis/browser-streaming-api";
import { catalogueArtworkApi } from "./apis/catalogue-artwork-api";
import { cloudSaveApi } from "./apis/cloud-save-api";
import { crossoverMacApi } from "./apis/crossover-mac-api";
import { downloads1Api } from "./apis/downloads-1-api";
import { downloads2Api } from "./apis/downloads-2-api";
import { emulation1Api } from "./apis/emulation-1-api";
import { emulation2Api } from "./apis/emulation-2-api";
import { emulation3Api } from "./apis/emulation-3-api";
import { epicApi } from "./apis/epic-api";
import { libraryGames1Api } from "./apis/library-games-1-api";
import { libraryGames2Api } from "./apis/library-games-2-api";
import { libraryGames3Api } from "./apis/library-games-3-api";
import { libraryGames4Api } from "./apis/library-games-4-api";
import { nxnativeApi } from "./apis/nxnative-api";
import { socialAuth1Api } from "./apis/social-auth-1-api";
import { socialAuth2Api } from "./apis/social-auth-2-api";
import { steamApi } from "./apis/steam-api";
import { systemSettings1Api } from "./apis/system-settings-1-api";
import { systemSettings2Api } from "./apis/system-settings-2-api";
import { musicApi } from "./apis/music-api";

contextBridge.exposeInMainWorld("electron", {
  ...fixesApi,
  ...remotePlayApi,
  ...agentApi,
  ...fileExplorerApi,
  ...achievementsApi,
  ...browserStreamingApi,
  ...catalogueArtworkApi,
  ...cloudSaveApi,
  ...crossoverMacApi,
  ...downloads1Api,
  ...downloads2Api,
  ...emulation1Api,
  ...emulation2Api,
  ...emulation3Api,
  ...epicApi,
  ...libraryGames1Api,
  ...libraryGames2Api,
  ...libraryGames3Api,
  ...libraryGames4Api,
  ...nxnativeApi,
  ...socialAuth1Api,
  ...socialAuth2Api,
  ...steamApi,
  ...systemSettings1Api,
  ...systemSettings2Api,
  ...musicApi,
});
