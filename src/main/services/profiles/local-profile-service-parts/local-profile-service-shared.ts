export const PROFILES_KEY = "localProfiles:list";

export const ACTIVE_PROFILE_KEY = "localProfiles:activeId";

export const profilePrefsKey = (id: string) => `localProfiles:prefs:${id}`;

export const profileGamesKey = (id: string) => `localProfiles:games:${id}`;

export const MAX_LOCAL_PROFILES = 4;

export const DEFAULT_COLORS = [
  "#e50914",
  "#7c5cff",
  "#00a8e8",
  "#10b981",
  "#f59e0b",
  "#ec4899",
];
