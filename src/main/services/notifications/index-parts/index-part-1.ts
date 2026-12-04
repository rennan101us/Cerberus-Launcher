import { Notification } from "electron";
import { t } from "i18next";
import trayIcon from "@resources/tray-icon.png?asset";
import fs from "node:fs";
import axios from "axios";
import path from "node:path";
import { achievementSoundPath } from "@main/constants";
import { logger } from "../../logger";
import type { Game, UserPreferences } from "@types";
import { db, levelKeys, themesSublevel } from "@main/level";
import { restartAndInstallUpdate } from "@main/events/autoupdater/restart-and-install-update";
import { SystemPath } from "../../system-path";
import { getThemeSoundPath } from "@main/helpers";
import { LocalNotificationManager } from "../local-notifications";
import { isCerberusDrawerFocused, publishCerberusAnnouncement } from "../cerberus-announcement";
import { buildDownloadFileName, transcodeNotificationIcon } from "../notification-icon";

export let notificationIconDirectory: Promise<string> | null = null;

export const getNotificationIconDirectory = () => {
  notificationIconDirectory ??= (async () => {
    const directory = path.join(
      SystemPath.getPath("temp"),
      "hydra-notifications"
    );

    await fs.promises.rm(directory, { recursive: true, force: true });
    await fs.promises.mkdir(directory, { recursive: true });

    return directory;
  })();

  return notificationIconDirectory;
};

export const getStaticImage = async (imagePath: string, removeSource = true) => {
  try {
    return await transcodeNotificationIcon(
      imagePath,
      await getNotificationIconDirectory()
    );
  } catch (error) {
    logger.error("Failed to transcode notification icon", imagePath, error);
    return undefined;
  } finally {
    // Downloaded inputs can be removed; shared local icons must be preserved.
    if (removeSource) {
      await fs.promises.unlink(imagePath).catch(() => undefined);
    }
  }
};

export async function downloadImage(url: string | null, signal?: AbortSignal) {
  if (signal?.aborted) return undefined;
  if (!url) return undefined;
  if (url.startsWith("local:")) {
    const image = await getStaticImage(url.slice("local:".length), false);
    return signal?.aborted ? undefined : image;
  }
  if (!url.startsWith("http")) return undefined;

  const fileName = buildDownloadFileName(url);
  const outputPath = path.join(await getNotificationIconDirectory(), fileName);
  const writer = fs.createWriteStream(outputPath);

  const response = await axios.get(url, {
    responseType: "stream",
    signal,
  });

  return new Promise<string | undefined>((resolve) => {
    let settled = false;
    const finish = (value: string | undefined) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      resolve(value);
    };
    const discardDownload = () =>
      fs.promises.unlink(outputPath).catch(() => undefined);
    const onAbort = () => {
      writer.destroy();
      void discardDownload();
      finish(undefined);
    };

    signal?.addEventListener("abort", onAbort, { once: true });
    writer.on("finish", async () => {
      const staticImagePath = await getStaticImage(outputPath);
      finish(signal?.aborted ? undefined : staticImagePath);
    });
    writer.on("error", () => {
      if (!signal?.aborted) logger.error("Failed to download image", { url });
      void discardDownload();
      finish(undefined);
    });
    response.data.pipe(writer);
  });
}

export async function getAchievementSoundPath(): Promise<string> {
  try {
    const allThemes = await themesSublevel.values().all();
    const activeTheme = allThemes.find((theme) => theme.isActive);

    if (activeTheme?.hasCustomSound) {
      const themeSoundPath = getThemeSoundPath(
        activeTheme.id,
        activeTheme.name
      );
      if (themeSoundPath) {
        return themeSoundPath;
      }
    }
  } catch (error) {
    logger.error("Failed to get theme sound path", error);
  }

  return achievementSoundPath;
}

export const publishDownloadCompleteNotification = async (game: Game) => {
  const userPreferences = await db.get<string, UserPreferences>(
    levelKeys.userPreferences,
    {
      valueEncoding: "json",
    }
  );

  const title = t("download_complete", { ns: "notifications" });
  const body = t("game_ready_to_install", {
    ns: "notifications",
    title: game.title,
  });

  const needsDesktopNotification =
    userPreferences?.downloadNotificationsEnabled && !isCerberusDrawerFocused();

  await LocalNotificationManager.createNotification(
    "DOWNLOAD_COMPLETE",
    title,
    body,
    {
      pictureUrl: game.iconUrl,
      url: `/game/${game.shop}/${game.objectId}`,
    }
  );

  if (needsDesktopNotification) {
    const notificationIcon = await downloadImage(game.iconUrl).catch(() => undefined);
    new Notification({ title, body, icon: notificationIcon }).show();
  }
};

export const publishDownloadHaltedNotification = async (game: Game) => {
  const userPreferences = await db.get<string, UserPreferences>(
    levelKeys.userPreferences,
    {
      valueEncoding: "json",
    }
  );

  if (!userPreferences?.downloadNotificationsEnabled) return;

  const title = t("download_halted", { ns: "notifications" });
  const body = t("download_halted_no_disk_space", {
    ns: "notifications",
    title: game.title,
  });
  publishCerberusAnnouncement({ title, description: body, url: "/downloads" });
  if (!isCerberusDrawerFocused()) {
    new Notification({ title, body, icon: await downloadImage(game.iconUrl) }).show();
  }
};

export const publishNotificationUpdateReadyToInstall = async (
  version: string
) => {
  const title = t("new_update_available", {
    ns: "notifications",
    version,
  });
  const body = t("restart_to_install_update", {
    ns: "notifications",
  });

  new Notification({
    title,
    body,
    icon: trayIcon,
  })
    .on("click", () => {
      restartAndInstallUpdate();
    })
    .show();

  // Create local notification
  await LocalNotificationManager.createNotification(
    "UPDATE_AVAILABLE",
    title,
    body
  );
};

export const publishLeaderboardNotification = async (
  content: { title: string; body: string; imageUrl: string | null },
  onClick: () => void,
  signal?: AbortSignal
) => {
  const notificationIcon =
    (await downloadImage(content.imageUrl, signal).catch(() => undefined)) ??
    trayIcon;
  if (signal?.aborted) return;

  publishCerberusAnnouncement({ title: content.title, description: content.body });
  const notification = new Notification({
    title: content.title,
    body: content.body,
    icon: notificationIcon,
  });
  notification.on("click", onClick);
  notification.show();
};
