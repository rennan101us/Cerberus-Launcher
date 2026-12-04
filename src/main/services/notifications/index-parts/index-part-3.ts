import { Notification } from "electron";
import { t } from "i18next";
import trayIcon from "@resources/tray-icon.png?asset";
import sound from "sound-play";
import icon from "@resources/icon.png?asset";
import { NotificationOptions, toXmlString } from "../xml";
import { WindowManager } from "../../window-manager";
import type { Game } from "@types";
import { LocalNotificationManager } from "../local-notifications";
import { isCerberusDrawerFocused, publishCerberusAnnouncement } from "../cerberus-announcement";
import { downloadImage, getAchievementSoundPath } from "./index-part-1";

export const publishExtractionCompleteNotification = async (game: Game) => {
  const title = t("extraction_complete", { ns: "notifications" });
  const body = t("game_extracted", {
    ns: "notifications",
    title: game.title,
  });

  if (!isCerberusDrawerFocused()) {
    new Notification({ title, body, icon: trayIcon }).show();
  }

  await LocalNotificationManager.createNotification(
    "EXTRACTION_COMPLETE",
    title,
    body,
    {
      pictureUrl: game.iconUrl,
      url: `/game/${game.shop}/${game.objectId}`,
    }
  );
};

export const publishNewAchievementNotification = async (info: {
  achievements: { title: string; iconUrl: string }[];
  unlockedAchievementCount: number;
  totalAchievementCount: number;
  gameTitle: string;
  gameIcon: string | null;
  suppressSound?: boolean;
}) => {
  const partialOptions =
    info.achievements.length > 1
      ? {
          title: t("achievements_unlocked_for_game", {
            ns: "achievement",
            gameTitle: info.gameTitle,
            achievementCount: info.achievements.length,
          }),
          body: info.achievements.map((a) => a.title).join(", "),
          icon: (await downloadImage(info.gameIcon)) ?? icon,
        }
      : {
          title: t("achievement_unlocked", { ns: "achievement" }),
          body: info.achievements[0].title,
          icon: (await downloadImage(info.achievements[0].iconUrl)) ?? icon,
        };

  const options: NotificationOptions = {
    ...partialOptions,
    silent: true,
    progress: {
      value: info.unlockedAchievementCount / info.totalAchievementCount,
      valueOverride: t("achievement_progress", {
        ns: "achievement",
        unlockedCount: info.unlockedAchievementCount,
        totalCount: info.totalAchievementCount,
      }),
    },
  };

  publishCerberusAnnouncement({ title: options.title, description: options.body ?? "" });
  if (!isCerberusDrawerFocused()) {
    new Notification({
      ...options,
      toastXml: toXmlString(options),
    }).show();
  }

  if (WindowManager.mainWindow) {
    WindowManager.mainWindow.webContents.send(
      "on-achievement-unlocked",
      info.suppressSound
    );
  } else if (!info.suppressSound && process.platform !== "linux") {
    const soundPath = await getAchievementSoundPath();
    sound.play(soundPath);
  }
};
