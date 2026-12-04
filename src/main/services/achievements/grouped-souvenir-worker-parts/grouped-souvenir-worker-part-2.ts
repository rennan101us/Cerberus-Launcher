import type { PendingAchievementSouvenir, PendingSouvenirAchievement, UpdatedUnlockedAchievements } from "@types";
import { achievementsLogger } from "../../logger";
import { AchievementImageService } from "../achievement-image-service";
import { PendingGroupedSouvenirStore } from "../grouped-souvenir-store";
import { getGroupedSouvenirFailure, isGroupedSouvenirNetworkFailure, isRejectedGroupedSouvenirRequest, type GroupedSouvenirFailure, type GroupedSouvenirRecoveryAction, type GroupedSouvenirRequestStage } from "../grouped-souvenir-retry-policy";
import { CONCURRENT_UPDATE_RETRY_DELAY_MS, CONCURRENT_UPDATE_ATTEMPTS, synchronizeAchievements, REJECTED_REQUEST_ATTEMPTS, AUTOMATIC_RETRY_ATTEMPTS, markSouvenirTerminal, pauseSouvenir, reconcileAchievementMemory } from "./grouped-souvenir-worker-part-1";

export const waitForConcurrentUpdate = (attempt: number) =>
  new Promise((resolve) => {
    setTimeout(
      resolve,
      CONCURRENT_UPDATE_RETRY_DELAY_MS * Math.max(1, attempt)
    );
  });

export const synchronizePendingSouvenir = async (
  pending: PendingAchievementSouvenir
) => {
  for (let attempt = 1; attempt <= CONCURRENT_UPDATE_ATTEMPTS; attempt++) {
    try {
      return await synchronizeAchievements(pending, pending.achievements, true);
    } catch (error) {
      const failure = getGroupedSouvenirFailure(
        error,
        pending.clientId,
        "synchronization"
      );
      if (
        failure.code !== "concurrent_update" ||
        attempt === CONCURRENT_UPDATE_ATTEMPTS
      ) {
        throw error;
      }

      achievementsLogger.warn(
        "Retrying grouped souvenir after a concurrent achievement update",
        { clientId: pending.clientId, attempt }
      );
      await waitForConcurrentUpdate(attempt);
    }
  }

  throw new Error("Concurrent souvenir synchronization retry exhausted");
};

export const authorizePendingSouvenir = async (
  attempted: PendingAchievementSouvenir
) => {
  const { authorization, image } =
    await AchievementImageService.authorizeAchievementImage(
      attempted.screenshotPath,
      attempted.remoteGameId,
      attempted.clientId
    );

  const imageKeyChanged = authorization.imageKey !== attempted.imageKey;
  const authorized: PendingAchievementSouvenir = {
    ...attempted,
    imageKey: authorization.imageKey,
    ...(imageKeyChanged && { uploadedAt: undefined }),
  };
  await PendingGroupedSouvenirStore.put(authorized);

  if (
    !authorized.uploadedAt &&
    authorization.status === "pending" &&
    authorization.presignedUrl
  ) {
    await AchievementImageService.uploadAuthorizedAchievementImage(
      authorization.presignedUrl,
      image
    );
    authorized.uploadedAt = Date.now();
    await PendingGroupedSouvenirStore.put(authorized);
  } else if (!authorized.uploadedAt && authorization.status === "pending") {
    throw new Error("Souvenir upload authorization has no upload URL");
  }

  return authorized;
};

export const getFailureState = (
  pending: PendingAchievementSouvenir,
  errorCode: string,
  error: unknown
) => ({
  lastErrorCode: errorCode,
  lastErrorCount:
    pending.lastErrorCode === errorCode ? (pending.lastErrorCount ?? 0) + 1 : 1,
  rejectedAttemptCount:
    (pending.rejectedAttemptCount ?? 0) +
    (isRejectedGroupedSouvenirRequest(error) ? 1 : 0),
  answeredFailureCount:
    (pending.answeredFailureCount ?? 0) +
    (isGroupedSouvenirNetworkFailure(error) ? 0 : 1),
});

export const getLimitedAction = (
  pending: PendingAchievementSouvenir,
  failure: GroupedSouvenirFailure,
  failureState: ReturnType<typeof getFailureState>,
  error: unknown
): GroupedSouvenirRecoveryAction => {
  const startsAchievementOnlyRecovery =
    failure.action === "abandon" && !pending.recoveryMode;
  if (
    failure.action === "terminal" ||
    failure.action === "pause" ||
    startsAchievementOnlyRecovery
  ) {
    return failure.action;
  }
  if (
    isRejectedGroupedSouvenirRequest(error) &&
    failureState.rejectedAttemptCount >= REJECTED_REQUEST_ATTEMPTS
  ) {
    return "terminal";
  }
  if (
    !isGroupedSouvenirNetworkFailure(error) &&
    failureState.answeredFailureCount >= AUTOMATIC_RETRY_ATTEMPTS
  ) {
    return "pause";
  }
  return failure.action;
};

export const classifyFailure = (
  pending: PendingAchievementSouvenir,
  error: unknown,
  stage: GroupedSouvenirRequestStage
): {
  failure: GroupedSouvenirFailure;
  failureState: ReturnType<typeof getFailureState>;
} => {
  const failure = getGroupedSouvenirFailure(error, pending.clientId, stage);
  const failureState = getFailureState(pending, failure.code, error);
  const action = getLimitedAction(pending, failure, failureState, error);
  return { failure: { ...failure, action }, failureState };
};

export const completeAchievementOnlyRecovery = async (
  pending: PendingAchievementSouvenir
) => {
  const recoveryAchievements =
    pending.recoveryAchievements ?? pending.achievements;

  let response: UpdatedUnlockedAchievements;
  try {
    response = await synchronizeAchievements(
      pending,
      recoveryAchievements,
      false
    );
  } catch (error) {
    const { failure, failureState } = classifyFailure(
      pending,
      error,
      "synchronization"
    );
    if (failure.action === "terminal") {
      await markSouvenirTerminal({ ...pending, ...failureState }, failure.code);
      return;
    }
    if (failure.action === "pause") {
      await pauseSouvenir({ ...pending, ...failureState }, failure.code);
      return;
    }
    await PendingGroupedSouvenirStore.put({
      ...pending,
      ...failureState,
      status: "pending",
      lastAttemptAt: Date.now(),
    });
    achievementsLogger.error(
      "Failed to synchronize achievements without an abandoned souvenir",
      { clientId: pending.clientId, error }
    );
    return;
  }

  await PendingGroupedSouvenirStore.put({
    ...pending,
    status: "terminal",
    recoveryMode: undefined,
    recoveryAchievements: undefined,
    pausedSubscriptionExpiresAt: undefined,
    lastAttemptAt: Date.now(),
  });
  achievementsLogger.warn(
    "Synchronized achievements without an abandoned souvenir",
    { clientId: pending.clientId, errorCode: pending.lastErrorCode }
  );

  try {
    await reconcileAchievementMemory(response, pending.ownerId);
  } catch (error) {
    achievementsLogger.error(
      "Failed to refresh local achievements after abandoning a souvenir",
      { clientId: pending.clientId, error }
    );
  }
};

export const prepareAchievementOnlyRecovery = async (
  pending: PendingAchievementSouvenir,
  errorCode: string,
  achievements: PendingSouvenirAchievement[]
) => {
  const recovery: PendingAchievementSouvenir = {
    ...pending,
    status: "pending",
    lastErrorCode: errorCode,
    recoveryMode: "sync_achievements_only",
    recoveryAchievements: achievements,
  };
  await PendingGroupedSouvenirStore.put(recovery);
  await completeAchievementOnlyRecovery(recovery);
};
