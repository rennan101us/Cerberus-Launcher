export const STEAM_COMMUNITY_ORIGIN = "https://steamcommunity.com";

export const shouldFetchSteamCommunityAchievements = (
  playTimeInSeconds: number
) => playTimeInSeconds > 0;

export const throwCommunityHttpError = (
  status: number,
  body: unknown,
  retryAfterSeconds: number | null = null
) => {
  const error = new Error(`steam-web-api-http-${status}`) as Error & {
    status: number;
    body: unknown;
    retryAfterSeconds: number | null;
  };
  error.name = "SteamWebApiHttpError";
  error.status = status;
  error.body = body;
  error.retryAfterSeconds = retryAfterSeconds;
  throw error;
};

export const throwCommunitySessionRequired = () => {
  const error = new Error("steam-session-required");
  error.name = "SteamSessionRequiredError";
  throw error;
};

export const STEAM_UNLOCK_MONTHS: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

export type SteamCommunityHtmlUnlock = {
  displayName: string;
  description: string;
  iconHash: string | null;
  unlockTime: string;
};

export type SteamGameAchievementSchemaItem = {
  internalName: string;
  localizedName: string;
  localizedDesc: string;
  icon: string;
  iconHash: string | null;
  hidden: boolean;
};

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const asTrimmedString = (value: unknown): string => {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value).trim();
  }
  return "";
};

export const decodeXmlText = (value: string) =>
  value
    .replaceAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .trim();

export const xmlTagValue = (block: string, tag: string) => {
  const match = new RegExp(String.raw`<${tag}>([\s\S]*?)</${tag}>`, "i").exec(
    block
  );
  return match ? decodeXmlText(match[1]) : "";
};

export const iconHashFromUrl = (value: string) => {
  const match = /(?:\/|^)([a-f0-9]{16,})\.[a-z]+(?:\?|$)/i.exec(value);
  return match ? match[1].toLowerCase() : null;
};

export const playerstatsPayload = (
  achievements: { apiname: string; achieved: number; unlocktime: number }[]
) => ({
  playerstats: { achievements },
});

export const parseSteamTimezoneOffsetSeconds = (
  value: string | null | undefined
) => {
  if (!value) return 0;
  const match = /^-?\d+/.exec(value);
  return match ? Number(match[0]) : 0;
};

export const isSteamCommunityLoginUrl = (value: string) => {
  if (!URL.canParse(value)) return false;

  const url = new URL(value);
  return (
    url.hostname === "login.steampowered.com" ||
    url.pathname === "/login" ||
    url.pathname.startsWith("/login/")
  );
};

export const isSteamCommunityPlayerstatsXml = (body: string) =>
  /<playerstats[\s>]/i.test(body);

export const isSteamCommunityPrivateStatsXml = (body: string) =>
  /<privacyState>\s*private\s*<\/privacyState>/i.test(body) &&
  !/<achievement\b/i.test(body);

export const parseSteamUnlockTimeText = (
  text: string,
  timeZoneOffsetSeconds = 0,
  nowMs = Date.now()
): string | null => {
  const dayFirst =
    /Unlocked\s+(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:,?\s+(\d{4}))?\s+@\s+(\d{1,2}):(\d{2})\s*(am|pm)/i.exec(
      text
    );
  const monthFirst =
    /Unlocked\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})(?:,?\s+(\d{4}))?\s+@\s+(\d{1,2}):(\d{2})\s*(am|pm)/i.exec(
      text
    );

  let day: number;
  let monthName: string;
  let year: number | null;
  let hour: number;
  let minute: number;
  let meridiem: string;

  if (dayFirst) {
    day = Number(dayFirst[1]);
    monthName = dayFirst[2];
    year = dayFirst[3] ? Number(dayFirst[3]) : null;
    hour = Number(dayFirst[4]);
    minute = Number(dayFirst[5]);
    meridiem = dayFirst[6];
  } else if (monthFirst) {
    monthName = monthFirst[1];
    day = Number(monthFirst[2]);
    year = monthFirst[3] ? Number(monthFirst[3]) : null;
    hour = Number(monthFirst[4]);
    minute = Number(monthFirst[5]);
    meridiem = monthFirst[6];
  } else {
    return null;
  }

  const month = STEAM_UNLOCK_MONTHS[monthName.slice(0, 3)];
  if (month == null || !Number.isFinite(day)) {
    return null;
  }

  const meridiemLower = meridiem.toLowerCase();
  if (meridiemLower === "pm" && hour < 12) hour += 12;
  if (meridiemLower === "am" && hour === 12) hour = 0;

  if (year == null) {
    year = new Date(nowMs).getUTCFullYear();
    const guessed =
      Date.UTC(year, month, day, hour, minute) - timeZoneOffsetSeconds * 1000;
    if (guessed > nowMs + 24 * 60 * 60 * 1000) {
      year -= 1;
    }
  }

  if (!Number.isFinite(year)) return null;

  const utcMs =
    Date.UTC(year, month, day, hour, minute) - timeZoneOffsetSeconds * 1000;
  return new Date(utcMs).toISOString();
};

export const parseSteamCommunityAchievementsXml = (xml: string) => {
  const blocks = xml.split(/<achievement\b/i).slice(1);

  return playerstatsPayload(
    blocks.flatMap((block) => {
      const apiname = xmlTagValue(block, "apiname");
      if (!apiname) return [];

      const closed = /closed\s*=\s*["']1["']/i.test(block);
      const unlockUnix = Number(xmlTagValue(block, "unlockTimestamp"));

      return [
        {
          apiname,
          achieved: closed ? 1 : 0,
          unlocktime: Number.isFinite(unlockUnix) ? unlockUnix : 0,
        },
      ];
    })
  );
};
