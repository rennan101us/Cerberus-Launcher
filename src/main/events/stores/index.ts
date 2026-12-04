import { registerEvent } from "../register-event";
import type { SteamDepotLoginInput, StoreProvider } from "@types";
import { SteamStoreService } from "@main/services/stores/steam-store-service";
import { EpicStoreService } from "@main/services/stores/epic-store-service";
import { GogStoreService } from "@main/services/stores/gog-store-service";
import { XboxCloudStoreService } from "@main/services/stores/xbox-cloud-store-service";
import { AmazonLunaStoreService } from "@main/services/stores/amazon-luna-store-service";
import { GeForceNowStoreService } from "@main/services/stores/geforce-now-store-service";
import { CloudStreamingManager } from "@main/services/cloud-streaming-manager";
import {
  EmbeddedCloudPlayer,
  type EmbeddedBounds,
} from "@main/services/cloud-streaming/embedded-cloud-player";
import { GogDownloadService } from "@main/services/stores/gog-download-service";
import { DepotDownloaderService } from "@main/services/stores/depot-downloader-service";
import { EpicDownloadService } from "@main/services/stores/epic-download-service";

registerEvent("storesGetAccounts", () => ({
  steam: SteamStoreService.getAccount(),
  epic: EpicStoreService.getAccount(),
  gog: GogStoreService.getAccount(),
  xbox: XboxCloudStoreService.getAccount(),
  luna: AmazonLunaStoreService.getAccount(),
  geforceNow: GeForceNowStoreService.getAccount(),
  steamAccounts: SteamStoreService.getAccounts(),
  epicAccounts: EpicStoreService.getAccounts(),
  gogAccounts: GogStoreService.getAccounts(),
  xboxAccounts: XboxCloudStoreService.getAccounts(),
  lunaAccounts: AmazonLunaStoreService.getAccounts(),
  geforceNowAccounts: GeForceNowStoreService.getAccounts(),
}));

registerEvent("storesGetSteamAuthState", () =>
  SteamStoreService.getAuthState()
);

registerEvent("storesStartSteamQrLogin", () =>
  SteamStoreService.startQrLogin()
);

registerEvent(
  "storesStartSteamCredentialsLogin",
  (_event, input: SteamDepotLoginInput) =>
    SteamStoreService.startCredentialsLogin(input.username, input.password)
);

registerEvent("storesSubmitSteamGuardCode", (_event, code: string) =>
  SteamStoreService.submitGuardCode(code)
);

registerEvent("storesCancelSteamLogin", () => {
  SteamStoreService.cancelLogin();
});

registerEvent("storesDisconnectSteam", (_event, accountId?: string) =>
  SteamStoreService.disconnect(accountId)
);

registerEvent("storesSyncSteamLibrary", () => SteamStoreService.syncLibrary());

registerEvent("storesStartEpicLogin", () => EpicStoreService.startLogin());

registerEvent("storesDisconnectEpic", (_event, accountId?: string) =>
  EpicStoreService.disconnect(accountId)
);

registerEvent("storesSyncEpicLibrary", () => EpicStoreService.syncLibrary());

registerEvent("storesStartGogLogin", () => GogStoreService.startLogin());

registerEvent("storesDisconnectGog", (_event, userId?: string) =>
  GogStoreService.disconnect(userId)
);

registerEvent("storesSyncGogLibrary", () => GogStoreService.syncLibrary());

registerEvent("storesStartXboxLogin", () => XboxCloudStoreService.startLogin());

registerEvent("storesSetPrimaryXboxAccount", (_event, gamertag: string) => {
  XboxCloudStoreService.setPrimaryAccount(gamertag);
});

registerEvent("storesDisconnectXbox", (_event, gamertag?: string) =>
  XboxCloudStoreService.disconnect(gamertag)
);

registerEvent("storesSyncXboxLibrary", () =>
  XboxCloudStoreService.syncLibrary()
);

registerEvent("storesStartLunaLogin", () => AmazonLunaStoreService.startLogin());

registerEvent("storesDisconnectLuna", (_event, accountName?: string) =>
  AmazonLunaStoreService.disconnect(accountName)
);

registerEvent("storesSyncLunaLibrary", () =>
  AmazonLunaStoreService.syncLibrary()
);

registerEvent("storesStartGeForceNowLogin", () =>
  GeForceNowStoreService.startLogin()
);

registerEvent("storesDisconnectGeForceNow", (_event, accountName?: string) =>
  GeForceNowStoreService.disconnect(accountName)
);

registerEvent(
  "storesRenameAccount",
  (
    _event,
    provider: "geforce_now" | "xbox" | "luna",
    currentAccountId: string,
    newDisplayName: string
  ) => {
    const trimmed = String(newDisplayName ?? "").trim();
    if (!trimmed) return { ok: false, error: "empty-name" };
    if (provider === "geforce_now") {
      return { ok: GeForceNowStoreService.renameAccount(currentAccountId, trimmed) };
    }
    if (provider === "xbox") {
      return { ok: XboxCloudStoreService.renameAccount(currentAccountId, trimmed) };
    }
    if (provider === "luna") {
      return { ok: AmazonLunaStoreService.renameAccount(currentAccountId, trimmed) };
    }
    return { ok: false, error: "unsupported-provider" };
  }
);

registerEvent("storesSyncGeForceNowLibrary", () =>
  GeForceNowStoreService.syncLibrary()
);

registerEvent("storesGetGeForceNowSettings", () =>
  GeForceNowStoreService.getSettings()
);

registerEvent(
  "storesUpdateGeForceNowSettings",
  (_event, partial: Partial<import("@types").GeForceNowSettings>) =>
    GeForceNowStoreService.updateSettings(partial)
);

registerEvent("storesGetGeForceNowAwdlStatus", () =>
  GeForceNowStoreService.getAwdlStatus()
);

registerEvent("cloudEmbeddedGetState", () => EmbeddedCloudPlayer.getState());

registerEvent("cloudEmbeddedSetBounds", (_event, bounds: EmbeddedBounds) => {
  EmbeddedCloudPlayer.setBounds(bounds);
});

registerEvent("cloudEmbeddedSetVisible", (_event, visible: boolean) => {
  EmbeddedCloudPlayer.setVisible(visible);
});

registerEvent("cloudEmbeddedToggleMute", () =>
  EmbeddedCloudPlayer.toggleMute()
);

registerEvent("cloudEmbeddedToggleFullscreen", () =>
  EmbeddedCloudPlayer.toggleFullscreen()
);

registerEvent("cloudEmbeddedReload", () => {
  EmbeddedCloudPlayer.reload();
});

registerEvent("cloudEmbeddedClose", () => EmbeddedCloudPlayer.closeSession());

registerEvent(
  "storesDisconnectAccount",
  (_event, provider: StoreProvider, accountId?: string) => {
    if (provider === "steam") return SteamStoreService.disconnect(accountId);
    if (provider === "epic") return EpicStoreService.disconnect(accountId);
    if (provider === "gog") return GogStoreService.disconnect(accountId);
    if (provider === "xbox") return XboxCloudStoreService.disconnect(accountId);
    if (provider === "luna") return AmazonLunaStoreService.disconnect(accountId);
    if (provider === "geforce_now") {
      return GeForceNowStoreService.disconnect(accountId);
    }
    return Promise.resolve();
  }
);

registerEvent("storesGetStreamQuality", () =>
  CloudStreamingManager.getQualityProfile()
);

registerEvent(
  "storesSetStreamQuality",
  (_event, quality: import("@types").CloudStreamQualityProfile) => {
    CloudStreamingManager.setQualityProfile(quality);
  }
);

registerEvent("storesGetStreamRegion", () =>
  CloudStreamingManager.getServerRegion()
);

registerEvent(
  "storesSetStreamRegion",
  (_event, region: import("@types").CloudStreamServerRegion) => {
    CloudStreamingManager.setServerRegion(region);
  }
);

registerEvent("storesFocusStreamWindow", (_event, gameKey?: string) => {
  CloudStreamingManager.focusStreamWindow(gameKey);
});

registerEvent("storesCancelStream", (_event, gameKey?: string) => {
  CloudStreamingManager.cancelStream(gameKey);
});

registerEvent("storesGetGogDownloads", (_event, gameId: string) =>
  GogDownloadService.getProductDownloads(gameId)
);

registerEvent("storesResolveGogDownlink", (_event, downlink: string) =>
  GogDownloadService.resolveDownlink(downlink)
);

registerEvent(
  "storesGetOwnedGames",
  async (_event, provider?: StoreProvider) => {
    if (provider === "steam") return SteamStoreService.getOwnedGames();
    if (provider === "epic") return EpicStoreService.getOwnedGames();
    if (provider === "gog") return GogStoreService.getOwnedGames();
    const [steam, epic, gog] = await Promise.all([
      SteamStoreService.getOwnedGames(),
      EpicStoreService.getOwnedGames(),
      GogStoreService.getOwnedGames(),
    ]);
    return [...steam, ...epic, ...gog];
  }
);

registerEvent(
  "storesStartGameDownload",
  async (
    _event,
    payload: {
      provider: StoreProvider;
      storeId: string;
      title: string;
      username?: string;
      password?: string;
      useQr?: boolean;
      installBaseDir?: string;
    }
  ) => {
    if (payload.provider === "steam") {
      return DepotDownloaderService.startSteamDownload({
        appId: payload.storeId,
        title: payload.title,
        username: payload.username,
        password: payload.password,
        useQr: payload.useQr,
        installBaseDir: payload.installBaseDir,
      });
    }
    if (payload.provider === "gog") {
      return GogDownloadService.startDownload({
        gameId: payload.storeId,
        title: payload.title,
        installBaseDir: payload.installBaseDir,
      });
    }
    return EpicDownloadService.startDownload({
      appName: payload.storeId,
      title: payload.title,
      installBaseDir: payload.installBaseDir,
    });
  }
);

registerEvent(
  "storesCancelGameDownload",
  async (_event, payload: { provider: StoreProvider; storeId: string }) => {
    if (payload.provider === "steam") {
      await DepotDownloaderService.cancelDownload(payload.storeId);
      return;
    }
    if (payload.provider === "gog") {
      await GogDownloadService.cancelDownload(payload.storeId);
      return;
    }
    await EpicDownloadService.cancelDownload(payload.storeId);
  }
);

registerEvent(
  "storesSubmitDownloadInput",
  (
    _event,
    payload: { provider: StoreProvider; storeId: string; value: string }
  ) => {
    if (payload.provider === "steam") {
      return DepotDownloaderService.submitInput(payload.storeId, payload.value);
    }
    return false;
  }
);

registerEvent("storesGetActiveDownloads", () => [
  ...DepotDownloaderService.getActiveDownloads(),
  ...EpicDownloadService.getActiveDownloads(),
  ...GogDownloadService.getActiveDownloads(),
]);
