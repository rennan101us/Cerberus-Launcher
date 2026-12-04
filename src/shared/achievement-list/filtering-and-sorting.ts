import type { UserAchievement } from "@types";
import type { ListableAchievement, AchievementStatusFilter, AchievementSortOption } from "./sets-and-comparison.js";

export interface AchievementListOptions<
  T extends ListableAchievement = ListableAchievement,
> {
  search: string;
  status: AchievementStatusFilter;
  sort: AchievementSortOption;
  isConcealed: (achievement: T) => boolean;
}

export const isAchievementConcealed = (
  achievement: Pick<UserAchievement, "hidden" | "unlocked">,
  showHiddenAchievements: boolean
) => achievement.hidden && !achievement.unlocked && !showHiddenAchievements;

export const getAchievementRarityScore = (
  achievement: Pick<UserAchievement, "points" | "globalUnlockPercentage">
) => {
  if (typeof achievement.globalUnlockPercentage === "number") {
    return 100 - achievement.globalUnlockPercentage;
  }

  return null;
};

export const getAchievementPointsScore = (
  achievement: Pick<UserAchievement, "points">
) => (typeof achievement.points === "number" ? achievement.points : null);

export const MIN_DISPLAYED_UNLOCK_PERCENTAGE = 0.1;

export const formatAchievementUnlockPercentage = (
  percentage: number,
  locale?: string
) => {
  const formatter = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
  });

  if (percentage > 0 && percentage < MIN_DISPLAYED_UNLOCK_PERCENTAGE) {
    return `<${formatter.format(MIN_DISPLAYED_UNLOCK_PERCENTAGE)}%`;
  }

  return `${formatter.format(percentage)}%`;
};

export const formatAchievementUnlockDateTime = (
  value: number | Date | string,
  language: string
) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  try {
    const day = new Intl.DateTimeFormat(language, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
    const time = new Intl.DateTimeFormat(language, {
      timeStyle: "short",
    }).format(date);

    return `${day} · ${time}`;
  } catch {
    return "";
  }
};

export const normalizeSearchText = (value: string) =>
  value
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase();

export const matchesSearch = (
  achievement: ListableAchievement,
  normalizedSearch: string,
  isConcealed: boolean
) => {
  if (!normalizedSearch) return true;
  if (isConcealed) return false;

  return [achievement.displayName, achievement.description ?? ""].some((text) =>
    normalizeSearchText(text).includes(normalizedSearch)
  );
};

export const matchesStatus = (
  achievement: ListableAchievement,
  status: AchievementStatusFilter
) => {
  if (status === "unlocked") return achievement.unlocked;
  if (status === "locked") return !achievement.unlocked;
  return true;
};

export type RarityScore = (achievement: ListableAchievement) => number | null;

export const getAchievementRarityScorer = (
  achievements: Pick<UserAchievement, "globalUnlockPercentage">[]
): RarityScore =>
  achievements.some(
    (achievement) => typeof achievement.globalUnlockPercentage === "number"
  )
    ? getAchievementRarityScore
    : getAchievementPointsScore;

export const compareScores = (
  aScore: number | null,
  bScore: number | null,
  sort: AchievementSortOption
) => {
  if (aScore === null && bScore === null) return 0;
  if (aScore === null) return 1;
  if (bScore === null) return -1;

  return sort === "most_rare" ? bScore - aScore : aScore - bScore;
};

export const compareByRarity = (
  a: ListableAchievement,
  b: ListableAchievement,
  sort: AchievementSortOption,
  getScore: RarityScore
) =>
  compareScores(getScore(a), getScore(b), sort) ||
  compareScores(
    getAchievementPointsScore(a),
    getAchievementPointsScore(b),
    sort
  );

export const compareByUnlockTime = (
  a: ListableAchievement,
  b: ListableAchievement,
  getScore: RarityScore
) => {
  if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
  if (!a.unlocked) return compareByRarity(a, b, "most_common", getScore);

  return (b.unlockTime ?? 0) - (a.unlockTime ?? 0);
};

export const getAchievementStatusCounts = (
  achievements: Pick<UserAchievement, "unlocked">[]
): Record<AchievementStatusFilter, number> => {
  const unlocked = achievements.filter(
    (achievement) => achievement.unlocked
  ).length;

  return {
    all: achievements.length,
    unlocked,
    locked: achievements.length - unlocked,
  };
};

export const filterAndSortAchievements = <T extends ListableAchievement>(
  achievements: T[],
  { search, status, sort, isConcealed }: AchievementListOptions<T>
): T[] => {
  const normalizedSearch = normalizeSearchText(search.trim());
  const getScore = getAchievementRarityScorer(achievements);

  const visible = achievements.filter(
    (achievement) =>
      matchesStatus(achievement, status) &&
      matchesSearch(achievement, normalizedSearch, isConcealed(achievement))
  );
  visible.sort((a, b) =>
    sort === "recently_unlocked"
      ? compareByUnlockTime(a, b, getScore)
      : compareByRarity(a, b, sort, getScore)
  );

  return visible;
};
