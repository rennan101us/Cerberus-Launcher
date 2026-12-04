import type { AchievementSet, ComparedAchievements, UserAchievement } from "@types";

export interface AchievementSetGroup<T> {
  key: string;
  set: AchievementSet | null;
  achievements: T[];
}

export const NO_SET_KEY = "none";

export const getAchievementSetKey = (achievement: {
  set?: AchievementSet | null;
}) => (achievement.set ? String(achievement.set.id) : NO_SET_KEY);

export const groupAchievementsBySet = <
  T extends { set?: AchievementSet | null },
>(
  achievements: T[]
): AchievementSetGroup<T>[] | null => {
  const groups = new Map<string, AchievementSetGroup<T>>();

  for (const achievement of achievements) {
    const key = getAchievementSetKey(achievement);
    const group = groups.get(key);
    if (group) {
      group.achievements.push(achievement);
    } else {
      groups.set(key, {
        key,
        set: achievement.set ?? null,
        achievements: [achievement],
      });
    }
  }

  const sets = [...groups.values()].filter((group) => group.set !== null);
  if (sets.length < 2) return null;

  sets.sort((a, b) => a.set!.order - b.set!.order || a.set!.id - b.set!.id);
  const withoutSet = groups.get(NO_SET_KEY);

  return withoutSet ? [...sets, withoutSet] : sets;
};

export interface VisibleAchievementSetGroup<T> {
  key: string;
  set: AchievementSet | null;
  totalCount: number;
  unlockedCount: number;
  achievements: T[];
}

export const getVisibleSetGroups = <
  T extends { set?: AchievementSet | null; unlocked: boolean },
>(
  setGroups: AchievementSetGroup<T>[],
  visible: T[]
): VisibleAchievementSetGroup<T>[] => {
  const visibleByKey = new Map<string, T[]>();
  for (const achievement of visible) {
    const key = getAchievementSetKey(achievement);
    const group = visibleByKey.get(key);
    if (group) {
      group.push(achievement);
    } else {
      visibleByKey.set(key, [achievement]);
    }
  }

  return setGroups
    .map((group) => ({
      key: group.key,
      set: group.set,
      totalCount: group.achievements.length,
      unlockedCount: group.achievements.filter(
        (achievement) => achievement.unlocked
      ).length,
      achievements: visibleByKey.get(group.key) ?? [],
    }))
    .filter((group) => group.achievements.length > 0);
};

export type AchievementListEntry<T> =
  | { type: "set"; group: VisibleAchievementSetGroup<T>; expanded: boolean }
  | { type: "achievement"; achievement: T };

export const buildAchievementListEntries = <T>(
  setGroups: VisibleAchievementSetGroup<T>[] | null,
  visible: T[],
  collapsedSetKeys: ReadonlySet<string>
): AchievementListEntry<T>[] => {
  if (!setGroups) {
    return visible.map((achievement) => ({ type: "achievement", achievement }));
  }

  return setGroups.flatMap((group): AchievementListEntry<T>[] => {
    const expanded = !collapsedSetKeys.has(group.key);
    const header: AchievementListEntry<T> = { type: "set", group, expanded };

    if (!expanded) return [header];

    return [
      header,
      ...group.achievements.map(
        (achievement): AchievementListEntry<T> => ({
          type: "achievement",
          achievement,
        })
      ),
    ];
  });
};

export const toggleSetKey = (current: ReadonlySet<string>, key: string) => {
  const next = new Set(current);
  if (next.has(key)) {
    next.delete(key);
  } else {
    next.add(key);
  }
  return next;
};

export const getAchievementKey = (
  achievement: Pick<UserAchievement, "name" | "canonicalAchievementId">
) => achievement.canonicalAchievementId ?? achievement.name;

export type AchievementSortOption =
  | "most_common"
  | "most_rare"
  | "recently_unlocked";

export type AchievementStatusFilter = "all" | "unlocked" | "locked";

export type ListableAchievement = Pick<
  UserAchievement,
  | "name"
  | "displayName"
  | "description"
  | "hidden"
  | "unlocked"
  | "points"
  | "globalUnlockPercentage"
> &
  Partial<Pick<UserAchievement, "unlockTime">>;

export type AchievementComparisonFilter =
  | "all"
  | "both"
  | "neither"
  | "owner"
  | "target";

export interface AchievementComparisonUnlocks {
  ownerUnlocked: boolean;
  targetUnlocked: boolean;
}

export const matchesAchievementComparisonFilter = (
  { ownerUnlocked, targetUnlocked }: AchievementComparisonUnlocks,
  filter: AchievementComparisonFilter
) => {
  if (filter === "both") return ownerUnlocked && targetUnlocked;
  if (filter === "neither") return !ownerUnlocked && !targetUnlocked;
  if (filter === "owner") return ownerUnlocked;
  if (filter === "target") return targetUnlocked;
  return true;
};

export const COMPARISON_FILTERS: AchievementComparisonFilter[] = [
  "all",
  "both",
  "neither",
  "owner",
  "target",
];

export const getAchievementComparisonCounts = (
  achievements: AchievementComparisonUnlocks[]
) =>
  Object.fromEntries(
    COMPARISON_FILTERS.map((filter) => [
      filter,
      achievements.filter((achievement) =>
        matchesAchievementComparisonFilter(achievement, filter)
      ).length,
    ])
  ) as Record<AchievementComparisonFilter, number>;

export const getComparedTargetAchievements = (
  compared: Pick<ComparedAchievements, "achievements">
): UserAchievement[] =>
  compared.achievements.map((achievement, index) => ({
    name: String(index),
    displayName: achievement.displayName,
    description: achievement.description,
    icon: achievement.icon,
    icongray: achievement.icon,
    hidden: achievement.hidden,
    points: achievement.points,
    globalUnlockPercentage: achievement.globalUnlockPercentage,
    set: achievement.set ?? null,
    unlocked: achievement.targetStat.unlocked,
    unlockTime: achievement.targetStat.unlocked
      ? achievement.targetStat.unlockTime
      : null,
    hardcoreUnlockTime: achievement.targetStat.unlocked
      ? (achievement.targetStat.hardcoreUnlockTime ?? null)
      : null,
  }));

export const getComparedOwnerUnlockedNames = (
  compared: Pick<ComparedAchievements, "achievements">
): Set<string> =>
  new Set(
    compared.achievements.flatMap((achievement, index) =>
      achievement.ownerStat?.unlocked ? [String(index)] : []
    )
  );
