import { Notification } from "electron";
import { registerEvent } from "../register-event";
import { t } from "i18next";
import { db, levelKeys } from "@main/level";
import type { UserPreferences } from "@types";
import {
  isCerberusDrawerFocused,
  publishCerberusAnnouncement,
} from "@main/services/notifications/cerberus-announcement";

const publishNewRepacksNotification = async (
  _event: Electron.IpcMainInvokeEvent,
  newRepacksCount: number
) => {
  if (newRepacksCount < 1) return;

  const userPreferences = await db.get<string, UserPreferences | null>(
    levelKeys.userPreferences,
    {
      valueEncoding: "json",
    }
  );

  if (userPreferences?.repackUpdatesNotificationsEnabled) {
    const title = t("repack_list_updated", { ns: "notifications" });
    const body = t("repack_count", {
      ns: "notifications",
      count: newRepacksCount,
    });
    publishCerberusAnnouncement({ title, description: body });
    if (!isCerberusDrawerFocused()) {
      new Notification({ title, body }).show();
    }
  }
};

registerEvent("publishNewRepacksNotification", publishNewRepacksNotification);
