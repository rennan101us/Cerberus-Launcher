import { registerEvent } from "../register-event";
import { LocalProfileService } from "@main/services/profiles/local-profile-service";
import type {
  CreateLocalProfileInput,
  UpdateLocalProfileInput,
} from "@types";

registerEvent("localProfilesGetState", async () => {
  return LocalProfileService.getState();
});

registerEvent(
  "localProfilesCreate",
  async (_event, input: CreateLocalProfileInput) => {
    return LocalProfileService.createProfile(input);
  }
);

registerEvent(
  "localProfilesUpdate",
  async (_event, id: string, patch: UpdateLocalProfileInput) => {
    return LocalProfileService.updateProfile(id, patch);
  }
);

registerEvent("localProfilesDelete", async (_event, id: string) => {
  return LocalProfileService.deleteProfile(id);
});

registerEvent("localProfilesSwitch", async (_event, id: string) => {
  return LocalProfileService.switchProfile(id);
});
