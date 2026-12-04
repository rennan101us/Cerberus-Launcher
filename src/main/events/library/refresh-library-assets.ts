import { registerEvent } from "../register-event";
import { HydraApi, mergeWithRemoteGamesUnlessFresh } from "@main/services";
import type { GameCollection } from "@types";

// Opening the library repeatedly should not refetch every remote page each time.
const REMOTE_LIBRARY_FRESH_MS = 60_000;

const refreshLibraryAssets = async () => {
  if (!HydraApi.getAuthContext()) return;

  if (!(await mergeWithRemoteGamesUnlessFresh(REMOTE_LIBRARY_FRESH_MS))) {
    throw new Error("library/refresh-failed");
  }
};

registerEvent("refreshLibraryAssets", refreshLibraryAssets);

const getLibraryCollections = async () => {
  const authContext = HydraApi.getAuthContext();
  if (!authContext) return [];

  return HydraApi.get<GameCollection[]>("/profile/games/collections", undefined, {
    authContext,
    needsAuth: true,
  });
};

registerEvent("getLibraryCollections", getLibraryCollections);
