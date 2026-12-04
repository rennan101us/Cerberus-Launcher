import type { SocialWindowsBounds, SocialWindowsSession } from "@types";

import { db, levelKeys } from "@main/level";
import { SocialHubService } from "./social/social-hub-service";
import { logger } from "./logger";
import { WindowManager } from "./window-manager";

export const saveSocialWindowsSession = async () => {
  if (!SocialHubService.hasConnectedAccount()) return;

  try {
    await WindowManager.saveOpenSocialWindowsBounds();
    await db.put<string, SocialWindowsSession>(
      levelKeys.socialWindowsSession,
      WindowManager.getSocialWindowsSession(),
      { valueEncoding: "json" }
    );
  } catch (error) {
    logger.error("Failed to save the friends and chat windows", error);
  }
};

export const loadSocialWindowsBounds = async () => {
  const bounds = await db
    .get<string, SocialWindowsBounds | null>(levelKeys.socialWindowsBounds, {
      valueEncoding: "json",
    })
    .catch(() => null);

  WindowManager.setSocialWindowsBounds(bounds);
};

export const restoreSocialWindows = async () => {
  await db.del(levelKeys.socialWindowsSession).catch(() => undefined);
  // Tanto a janela de amigos quanto o chat devem sempre iniciar fechados na inicialização.
  return;
};
