import type { UserAchievement } from "@types";
import { getAchievementKey, type AchievementListEntry } from "@shared";
import { getAchievementRowId, getAchievementSetId } from "../../../components/pages/game-achievements";

export const ESTIMATED_ROW_HEIGHT = 92;

export const ESTIMATED_SET_HEADER_HEIGHT = 72;

export const ROW_GAP = 4;

export const OVERSCAN = 6;

export const getListEntryId = (entry: AchievementListEntry<UserAchievement>) =>
  entry.type === "set"
    ? getAchievementSetId(entry.group.key)
    : getAchievementRowId(getAchievementKey(entry.achievement));
