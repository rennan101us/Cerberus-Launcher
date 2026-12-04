import { Notification } from "electron";
import { t } from "i18next";
import trayIcon from "@resources/tray-icon.png?asset";
import sound from "sound-play";
import { chatMessageSoundPath } from "@main/constants";
import icon from "@resources/icon.png?asset";
import { NotificationOptions, toXmlString } from "../xml";
import { logger } from "../../logger";
import { WindowManager } from "../../window-manager";
import type { UserPreferences, UserProfile } from "@types";
import { db, levelKeys } from "@main/level";
import { isCerberusDrawerFocused, publishCerberusAnnouncement } from "../cerberus-announcement";
import { downloadImage, getAchievementSoundPath } from "./index-part-1";

export const publishNewFriendRequestNotification = async (
  user: UserProfile,
  signal?: AbortSignal
) => {
  if (signal?.aborted) return;
  const userPreferences = await db.get<string, UserPreferences | null>(
    levelKeys.userPreferences,
    {
      valueEncoding: "json",
    }
  );

  if (signal?.aborted) return;
  if (!userPreferences?.friendRequestNotificationsEnabled) return;

  const title = t("new_friend_request_title", { ns: "notifications" });
  const body = t("new_friend_request_description", {
    ns: "notifications",
    displayName: user.displayName,
  });
  publishCerberusAnnouncement({ title, description: body, url: "/notifications" });
  if (isCerberusDrawerFocused()) return;

  const notificationIcon =
    (user?.profileImageUrl
      ? await downloadImage(user.profileImageUrl, signal)
      : undefined) ?? trayIcon;
  if (signal?.aborted) return;

  new Notification({ title, body, icon: notificationIcon }).show();
};

export const publishFriendStartedPlayingGameNotification = async (
  friend: {
    displayName: string;
    profileImageUrl: string | null;
    gameTitle: string | null;
  },
  signal?: AbortSignal
) => {
  if (signal?.aborted) return;
  const title = t("friend_started_playing_game", {
    ns: "notifications",
    displayName: friend.displayName,
  });
  const body = friend.gameTitle ?? undefined;
  publishCerberusAnnouncement({ title, description: body ?? "" });
  if (isCerberusDrawerFocused()) return;

  const notificationIcon =
    (friend.profileImageUrl
      ? await downloadImage(friend.profileImageUrl, signal)
      : undefined) ?? trayIcon;
  if (signal?.aborted) return;

  new Notification({ title, body, icon: notificationIcon }).show();
};

export const CHAT_NOTIFICATION_BODY_MAX_LENGTH = 200;

export const CHAT_MESSAGE_SOUND_VOLUME = 0.35;

export const playChatMessageSound = () => {
  if (WindowManager.sendToFirstLoadedWindow("on-chat-message-sound")) return;
  if (process.platform === "linux") return;

  sound
    .play(chatMessageSoundPath, CHAT_MESSAGE_SOUND_VOLUME)
    .catch((error) => logger.error("Failed to play chat message sound", error));
};

export const chatMessageNotifications = new Map<string, Notification>();

export const CHAT_UNREAD_SUMMARY_NOTIFICATION_KEY = "unread-summary";

export let chatNotificationSession = 0;

export const closeChatNotifications = () => {
  chatNotificationSession++;

  const notifications = [...chatMessageNotifications.values()];
  chatMessageNotifications.clear();
  for (const notification of notifications) notification.close();
};

export const showChatNotification = async (
  key: string,
  content: { title: string; body: string; imageUrl: string | null },
  onClick: () => void,
  signal?: AbortSignal
) => {
  if (signal?.aborted) return;
  const session = chatNotificationSession;
  const notificationIcon =
    (content.imageUrl
      ? await downloadImage(content.imageUrl, signal)
      : undefined) ?? trayIcon;
  if (signal?.aborted || session !== chatNotificationSession) return;

  chatMessageNotifications.get(key)?.close();

  const body =
    content.body.length > CHAT_NOTIFICATION_BODY_MAX_LENGTH
      ? `${content.body.slice(0, CHAT_NOTIFICATION_BODY_MAX_LENGTH)}…`
      : content.body;
  publishCerberusAnnouncement({ title: content.title, description: body });
  // Silent: chat plays its own sound instead of the system one.
  const notification = new Notification({
    title: content.title,
    body,
    icon: notificationIcon,
    silent: true,
  });

  notification.on("click", () => {
    if (session === chatNotificationSession) onClick();
  });
  notification.on("close", () => {
    if (chatMessageNotifications.get(key) === notification) {
      chatMessageNotifications.delete(key);
    }
  });

  chatMessageNotifications.set(key, notification);
  notification.show();

  if (!WindowManager.isChatWindowFocused()) playChatMessageSound();
};

export type ChatSender = Pick<UserProfile, "id" | "displayName" | "profileImageUrl">;

export const publishChatMessageNotification = (
  sender: ChatSender,
  body: string,
  onClick: () => void,
  signal?: AbortSignal
) =>
  showChatNotification(
    sender.id,
    {
      title: t("chat_message_title", {
        ns: "notifications",
        displayName: sender.displayName,
      }),
      body,
      imageUrl: sender.profileImageUrl,
    },
    onClick,
    signal
  );

export const publishChatUnreadNotification = (
  unread:
    | { kind: "friend"; sender: ChatSender; messageCount: number }
    | { kind: "summary"; friendCount: number; messageCount: number },
  onClick: () => void,
  signal?: AbortSignal
) =>
  unread.kind === "friend"
    ? showChatNotification(
        unread.sender.id,
        {
          title: t("chat_message_title", {
            ns: "notifications",
            displayName: unread.sender.displayName,
          }),
          body: t("chat_unread_from_friend", {
            ns: "notifications",
            count: unread.messageCount,
          }),
          imageUrl: unread.sender.profileImageUrl,
        },
        onClick,
        signal
      )
    : showChatNotification(
        CHAT_UNREAD_SUMMARY_NOTIFICATION_KEY,
        {
          title: t("chat_unread_summary_title", {
            ns: "notifications",
            count: unread.messageCount,
          }),
          body: t("chat_unread_summary_body", {
            ns: "notifications",
            count: unread.friendCount,
          }),
          imageUrl: null,
        },
        onClick,
        signal
      );

export const publishCombinedNewAchievementNotification = async (
  achievementCount,
  gameCount
) => {
  const options: NotificationOptions = {
    title: t("achievement_unlocked", { ns: "achievement" }),
    body: t("new_achievements_unlocked", {
      ns: "achievement",
      gameCount,
      achievementCount,
    }),
    icon,
    silent: true,
  };

  publishCerberusAnnouncement({ title: options.title, description: options.body ?? "" });
  if (!isCerberusDrawerFocused()) {
    new Notification({
      ...options,
      toastXml: toXmlString(options),
    }).show();
  }

  if (WindowManager.mainWindow) {
    WindowManager.mainWindow.webContents.send("on-achievement-unlocked");
  } else if (process.platform !== "linux") {
    const soundPath = await getAchievementSoundPath();
    sound.play(soundPath);
  }
};
