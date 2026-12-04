import { randomUUID } from "node:crypto";
import { gamesSublevel } from "@main/level";
import type { PendingAchievementSouvenir } from "@types";
import { achievementsLogger } from "../../logger";
import { AchievementSouvenirStore } from "../achievement-souvenir-store";
import { PendingGroupedSouvenirStore } from "../grouped-souvenir-store";
import { isMissingGroupedSouvenirScreenshot, type GroupedSouvenirRequestStage } from "../grouped-souvenir-retry-policy";
import { getGameAchievementData } from "../get-game-achievement-data";
import { classifyFailure, prepareAchievementOnlyRecovery, completeAchievementOnlyRecovery, authorizePendingSouvenir, synchronizePendingSouvenir } from "./grouped-souvenir-worker-part-2";
import { markSouvenirTerminal, pauseSouvenir, INCOMPLETE_UPLOAD_REAUTHORIZE_ATTEMPTS, getCurrentUser, reconcileAchievementMemory } from "./grouped-souvenir-worker-part-1";

export const getCurrentCatalogueAchievements = async (
  pending: PendingAchievementSouvenir
) => {
  const game = await gamesSublevel.get(pending.gameKey).catch(() => null);
  if (!game) return null;

  const catalogue = await getGameAchievementData(
    game.objectId,
    game.shop,
    false
  ).catch((error) => {
    achievementsLogger.error(
      "Failed to refresh the achievement catalogue for souvenir recovery",
      { clientId: pending.clientId, error }
    );
    return null;
  });
  if (!catalogue) return null;

  const catalogueNames = new Set(
    catalogue.map((achievement) => achievement.name.toUpperCase())
  );
  return pending.achievements.filter((achievement) =>
    catalogueNames.has(achievement.name.toUpperCase())
  );
};

export const persistGroupedSouvenirFailure = async (
  pending: PendingAchievementSouvenir,
  error: unknown,
  stage: GroupedSouvenirRequestStage
) => {
  const { failure, failureState } = classifyFailure(pending, error, stage);

  if (failure.action === "terminal") {
    await markSouvenirTerminal({ ...pending, ...failureState }, failure.code);
    return;
  } else if (failure.action === "pause") {
    await pauseSouvenir({ ...pending, ...failureState }, failure.code);
    return;
  } else if (failure.action === "reauthorize_same_id") {
    await PendingGroupedSouvenirStore.put({
      ...pending,
      imageKey: undefined,
      uploadedAt: undefined,
      status: "pending",
      ...failureState,
    });
  } else if (failure.action === "rotate_id_and_reupload") {
    const rotated = {
      ...pending,
      clientId: randomUUID(),
      imageKey: undefined,
      uploadedAt: undefined,
      status: "pending" as const,
      ...failureState,
    };
    await PendingGroupedSouvenirStore.replaceClientId(
      pending.clientId,
      rotated
    );
  } else if (failure.action === "rebuild") {
    const validAchievements = await getCurrentCatalogueAchievements(pending);
    if (validAchievements === null) {
      await PendingGroupedSouvenirStore.put({
        ...pending,
        status: "pending",
        ...failureState,
      });
    } else if (validAchievements.length === 0) {
      await prepareAchievementOnlyRecovery(
        { ...pending, ...failureState },
        failure.code,
        []
      );
      return;
    } else {
      await PendingGroupedSouvenirStore.put({
        ...pending,
        achievements: validAchievements,
        status: "pending",
        ...failureState,
      });
    }
  } else if (failure.action === "abandon") {
    await prepareAchievementOnlyRecovery(
      { ...pending, ...failureState },
      failure.code,
      pending.achievements
    );
    return;
  } else {
    const shouldReauthorizeIncompleteUpload =
      failure.code === "achievements/souvenir-upload-incomplete" &&
      failureState.lastErrorCount >= INCOMPLETE_UPLOAD_REAUTHORIZE_ATTEMPTS;
    await PendingGroupedSouvenirStore.put({
      ...pending,
      ...(shouldReauthorizeIncompleteUpload && {
        imageKey: undefined,
        uploadedAt: undefined,
      }),
      status: "pending",
      ...failureState,
    });
  }

  achievementsLogger.error("Failed to synchronize grouped souvenir", {
    clientId: pending.clientId,
    action: failure.action,
    errorCode: failure.code,
    error,
  });
};

export const getSubscriptionExpiryAtAttempt = async (ownerId: string) => {
  const user = await getCurrentUser().catch(() => null);
  if (user?.id !== ownerId) return null;
  const expiresAt = new Date(user.subscription?.expiresAt ?? 0).getTime();
  return Number.isFinite(expiresAt) && expiresAt > 0 ? expiresAt : null;
};

export const processPendingSouvenir = async (
  pending: PendingAchievementSouvenir
): Promise<"synced" | "missing-screenshot" | "failed"> => {
  const attempted: PendingAchievementSouvenir = {
    ...pending,
    attemptCount: pending.attemptCount + 1,
    lastAttemptAt: Date.now(),
    pausedSubscriptionExpiresAt: await getSubscriptionExpiryAtAttempt(
      pending.ownerId
    ),
  };
  await PendingGroupedSouvenirStore.put(attempted);

  if (attempted.recoveryMode === "sync_achievements_only") {
    await completeAchievementOnlyRecovery(attempted);
    return "failed";
  }

  let requestStage: GroupedSouvenirRequestStage = "authorization";
  try {
    const authorized = await authorizePendingSouvenir(attempted);
    requestStage = "synchronization";
    const response = await synchronizePendingSouvenir(authorized);

    const acknowledgement = response.souvenirs?.find(
      (souvenir) => souvenir.clientId === authorized.clientId
    );
    if (!acknowledgement) {
      throw new Error(
        "Grouped souvenir response did not acknowledge client ID"
      );
    }

    await PendingGroupedSouvenirStore.acknowledge(
      authorized,
      acknowledgement.id
    );

    try {
      const game = await gamesSublevel
        .get(authorized.gameKey)
        .catch(() => null);
      if (game) AchievementSouvenirStore.invalidate(game.shop, game.objectId);
      await reconcileAchievementMemory(response, authorized.ownerId);
    } catch (error) {
      achievementsLogger.error(
        "Failed to refresh local state after synchronizing grouped souvenir",
        { clientId: authorized.clientId, error }
      );
    }
    return "synced";
  } catch (error) {
    const failed = await PendingGroupedSouvenirStore.get(
      pending.clientId
    ).catch(() => null);
    if (!failed) return "failed";

    if (isMissingGroupedSouvenirScreenshot(error)) {
      await PendingGroupedSouvenirStore.delete(pending.clientId);
      achievementsLogger.warn(
        "Removed grouped souvenir because its screenshot is missing",
        { clientId: pending.clientId, screenshotPath: pending.screenshotPath }
      );
      return "missing-screenshot";
    }

    await persistGroupedSouvenirFailure(failed, error, requestStage);
    return "failed";
  }
};
