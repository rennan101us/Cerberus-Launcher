import { type RefObject } from "react";
import { useNavigationScreenActions } from "../../../hooks";
import { getPreferredGameAssets } from "../../../helpers";
import type { LibraryGame, MergedNotification, Notification } from "@types";
import { buildSouvenirNotificationTarget, CLOUD_GIFT_RECEIVED_NOTIFICATION } from "@shared";

export const DROPDOWN_OFFSET = 16;

export const DROPDOWN_REGION_ID = "sidebar-notifications-dropdown-region";

export interface SidebarNotificationsDropdownProps {
  anchorRef: RefObject<HTMLButtonElement>;
  visible: boolean;
  onClose: () => void;
  onRestoringFocusChange: (isRestoring: boolean) => void;
  onUnreadCountChange: (count: number) => void;
  restoreFocusId: string;
}

export interface SidebarNotificationsBackActionProps {
  onBack: () => void;
}

export function SidebarNotificationsBackAction({
  onBack,
}: Readonly<SidebarNotificationsBackActionProps>) {
  useNavigationScreenActions({
    press: {
      b: onBack,
    },
  });

  return null;
}

export function parseApiNotificationPath(notificationUrl: string) {
  const url = new URL(notificationUrl, "http://localhost");
  const gameTitle = url.searchParams.get("title");
  const showReviews = url.searchParams.get("reviews");

  if (url.pathname.startsWith("/game/")) {
    const params = new URLSearchParams();
    if (gameTitle) params.set("title", gameTitle);
    if (showReviews) params.set("reviews", showReviews);
    const queryString = params.toString();
    return queryString ? `${url.pathname}?${queryString}` : url.pathname;
  }

  return notificationUrl;
}

export function resolveBigPicturePath(path: string) {
  if (/^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(path)) return path;
  if (path.startsWith("/big-picture")) return path;
  return `/big-picture${path}`;
}

export const GENERIC_NOTIFICATION_CONTENT = {
  title: "Notification",
  description: "",
};

export function getApiNotificationContent(
  notification: Notification,
  t: (key: string, options?: Record<string, unknown>) => string
) {
  switch (notification.type) {
    case "FRIEND_REQUEST_RECEIVED":
      return {
        title: "New friend request",
        description: `${notification.variables.senderDisplayName ?? "Someone"} has sent you a friend request!`,
      };
    case "FRIEND_REQUEST_ACCEPTED":
      return {
        title: "Friend request accepted",
        description: `${notification.variables.accepterDisplayName ?? "Someone"} accepted your friend request.`,
      };
    case "BADGE_RECEIVED":
      return {
        title: "New badge received",
        description: notification.variables.badgeName ?? "",
      };
    case "REVIEW_UPVOTE":
      return {
        title: `${notification.variables.gameTitle ?? "Your review"} got an upvote`,
        description: `${notification.variables.upvoteCount ?? "1"} upvotes on your review.`,
      };
    case "REVIEW_ANSWER":
      return {
        title: `New reply to your review for ${notification.variables.gameTitle ?? "your review"}`,
        description: `${notification.variables.answerAuthorDisplayName ?? "Someone"} replied to your review.`,
      };
    case "REVIEW_ANSWER_UPVOTE":
      return {
        title: `Your reply for ${notification.variables.gameTitle ?? "a review"} got an upvote`,
        description: `${notification.variables.upvoteCount ?? "1"} upvotes on your reply.`,
      };
    case CLOUD_GIFT_RECEIVED_NOTIFICATION: {
      const durationMonths = Number(notification.variables.durationMonths);

      return {
        title: Number.isFinite(durationMonths)
          ? t("cloud_gift_received_title", { count: durationMonths })
          : t("cloud_gift_received_title"),
        description: t("cloud_gift_received_description", {
          displayName: notification.variables.buyerDisplayName,
        }),
      };
    }
    case "SOUVENIR_LIKE": {
      const likeCount = Number(notification.variables.likeCount ?? 1);
      return {
        title: `Your souvenir from ${notification.variables.gameTitle ?? "your game"} got a like!`,
        description: `Your souvenir received ${likeCount} new ${likeCount === 1 ? "like" : "likes"}`,
      };
    }
    default:
      return GENERIC_NOTIFICATION_CONTENT;
  }
}

export function getNotificationContent(
  notification: MergedNotification,
  t: (key: string, options?: Record<string, unknown>) => string
) {
  if (notification.source === "local") {
    return {
      title: notification.title,
      description: notification.description,
    };
  }

  return getApiNotificationContent(notification, t);
}

export function isHydraNotification(notification: MergedNotification) {
  return (
    notification.source === "local" &&
    (notification.type === "UPDATE_AVAILABLE" ||
      notification.type === "SCAN_GAMES_COMPLETE")
  );
}

export function isAchievementNotification(notification: MergedNotification) {
  return (
    notification.source === "local" &&
    notification.type === "ACHIEVEMENT_UNLOCKED"
  );
}

export function getNotificationUrl(notification: MergedNotification) {
  if (!notification.url) return null;
  const target =
    notification.source === "api"
      ? parseApiNotificationPath(notification.url)
      : notification.url;

  if (notification.source !== "api" || notification.type !== "SOUVENIR_LIKE") {
    return target;
  }

  return buildSouvenirNotificationTarget(target, notification.variables);
}

export function getNotificationGameRoute(notification: MergedNotification) {
  const url = getNotificationUrl(notification);
  if (!url) return null;

  const pathname = url.startsWith("/big-picture")
    ? url.slice("/big-picture".length) || "/"
    : url;
  const match = pathname.match(/^\/game\/([^/?#]+)\/([^/?#]+)/);
  if (!match) return null;

  return {
    shop: decodeURIComponent(match[1]),
    objectId: decodeURIComponent(match[2]),
  };
}

export function getGameImageUrlFromLibrary(
  notification: MergedNotification,
  library: LibraryGame[]
) {
  if (notification.pictureUrl) return notification.pictureUrl;

  const gameRoute = getNotificationGameRoute(notification);
  if (!gameRoute) return null;

  const game = library.find(
    (libraryGame) =>
      libraryGame.shop === gameRoute.shop &&
      libraryGame.objectId === gameRoute.objectId
  );

  return getPreferredGameAssets(game, null).iconUrl;
}

export function getApiNotificationIsServerRead(
  notifications: Notification[],
  notificationId: string
) {
  return notifications.find(
    (notification) => notification.id === notificationId
  )?.isRead;
}

export function getNotificationFocusKey(notification: MergedNotification) {
  return `${notification.source}:${notification.id}`;
}

export function getNotificationItemFocusId(notification: MergedNotification) {
  return `sidebar-notifications-dropdown-item:${getNotificationFocusKey(notification)}`;
}

export function getNotificationMenuFocusId(notification: MergedNotification) {
  return `sidebar-notifications-dropdown-menu:${getNotificationFocusKey(notification)}`;
}
