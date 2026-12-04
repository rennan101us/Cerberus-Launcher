import {
  getCloudSaveAccessAction,
  SubscriptionRequiredError,
} from "@shared";

import { HydraApi } from "../hydra-api";

export const canAccessCloudSaves = (
  _isLoggedIn = true,
  hasActiveSubscription = HydraApi.hasActiveSubscription()
) => getCloudSaveAccessAction(true, hasActiveSubscription) === "open";

export const assertCloudSaveSubscription = (
  _isLoggedIn = true,
  hasActiveSubscription = HydraApi.hasActiveSubscription()
) => {
  if (!hasActiveSubscription) {
    throw new SubscriptionRequiredError();
  }
};
