import { StoreAccountStorage } from "@main/services/stores/store-account-storage";
import { LoginSession, EAuthTokenPlatformType } from "steam-session";

export interface SteamXmlAchievement {
  name: string;
  displayName: string;
  description: string;
  icon: string;
  icongray: string;
  hidden: boolean;
  unlocked: boolean;
  unlockTime: number | null;
}

export const decodeXmlText = (raw: string): string =>
  raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

export const parseSteamStatsXml = (xml: string): SteamXmlAchievement[] => {
  const results: SteamXmlAchievement[] = [];
  const blockRegex = /<achievement\s+closed="([01])">([\s\S]*?)<\/achievement>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(xml)) !== null) {
    const unlocked = match[1] === "1";
    const body = match[2];
    const readTag = (tag: string): string => {
      const m = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, "i").exec(body);
      return m ? decodeXmlText(m[1]) : "";
    };
    const apiname = readTag("apiname");
    if (!apiname) continue;
    const tsRaw = readTag("unlockTimestamp");
    const tsNum = tsRaw ? Number.parseInt(tsRaw, 10) : NaN;
    results.push({
      name: apiname,
      displayName: readTag("name") || apiname,
      description: readTag("description"),
      icon: readTag("iconClosed"),
      icongray: readTag("iconOpen") || readTag("iconClosed"),
      hidden: false,
      unlocked,
      unlockTime: unlocked && Number.isFinite(tsNum) ? tsNum : null,
    });
  }
  return results;
};

export const fetchConnectedSteamAchievements = async (
  steamAppId: string
): Promise<SteamXmlAchievement[]> => {
  try {
    const accounts = new StoreAccountStorage().getSteamAccounts();
    if (!accounts.length) return [];

    for (const acc of accounts) {
      const steamId64 = acc.steamId64;
      if (!steamId64) continue;

      const headers: Record<string, string> = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      };
      let accessToken: string | null = null;

      if (acc.refreshToken) {
        try {
          const session = new LoginSession(EAuthTokenPlatformType.SteamClient);
          session.refreshToken = acc.refreshToken;
          try {
            await session.refreshAccessToken();
            accessToken = session.accessToken || null;
          } catch {
            // Token refresh optional; still try web cookies below
          }
          const cookies = await session.getWebCookies();
          const communityCookies = cookies.filter(
            (c) =>
              (c.includes("steamLoginSecure=") || c.includes("sessionid=")) &&
              (!c.toLowerCase().includes("domain=") ||
                c.toLowerCase().includes("steamcommunity.com"))
          );
          if (communityCookies.length > 0) {
            headers.Cookie = communityCookies
              .map((c) => c.split(";")[0])
              .join("; ");
          }
        } catch {
          // Fall back to public XML fetch
        }
      }

      // 1. Authenticated Steam Web API (works even for Private / Friends-Only profiles)
      if (accessToken) {
        try {
          const [playerRes, schemaRes] = await Promise.all([
            fetch(
              `https://api.steampowered.com/IPlayerService/GetPlayerAchievements/v1/?access_token=${encodeURIComponent(accessToken)}&steamid=${encodeURIComponent(steamId64)}&appid=${encodeURIComponent(steamAppId)}&l=brazilian`,
              { signal: AbortSignal.timeout(8000) }
            ).catch(() => null),
            fetch(
              `https://api.steampowered.com/IPlayerService/GetGameAchievements/v1/?access_token=${encodeURIComponent(accessToken)}&appid=${encodeURIComponent(steamAppId)}&l=brazilian`,
              { signal: AbortSignal.timeout(8000) }
            ).catch(() => null),
          ]);

          if (playerRes?.ok) {
            const playerJson = (await playerRes.json().catch(() => null)) as {
              response?: {
                achievements?: Array<{
                  apiname?: string;
                  achieved?: number;
                  unlocktime?: number;
                  name?: string;
                  description?: string;
                }>;
              };
            } | null;
            const schemaJson = schemaRes?.ok
              ? ((await schemaRes.json().catch(() => null)) as {
                  response?: {
                    achievements?: Array<{
                      internal_name?: string;
                      localized_name?: string;
                      localized_desc?: string;
                      icon?: string;
                      icon_gray?: string;
                      hidden?: boolean;
                    }>;
                  };
                } | null)
              : null;

            const schemaMap = new Map<
              string,
              {
                localized_name?: string;
                localized_desc?: string;
                icon?: string;
                icon_gray?: string;
                hidden?: boolean;
              }
            >();
            for (const s of schemaJson?.response?.achievements ?? []) {
              if (s.internal_name) {
                schemaMap.set(s.internal_name.toUpperCase(), s);
              }
            }

            const rawPlayerAchievements =
              playerJson?.response?.achievements ?? [];
            if (rawPlayerAchievements.length > 0) {
              const iconBase = `https://cdn.fastly.steamstatic.com/steamcommunity/public/images/apps/${steamAppId}/`;
              return rawPlayerAchievements
                .filter((a) => Boolean(a.apiname))
                .map((a) => {
                  const key = (a.apiname ?? "").toUpperCase();
                  const s = schemaMap.get(key);
                  const icon = s?.icon
                    ? s.icon.startsWith("http")
                      ? s.icon
                      : `${iconBase}${s.icon}`
                    : "";
                  const icongray = s?.icon_gray
                    ? s.icon_gray.startsWith("http")
                      ? s.icon_gray
                      : `${iconBase}${s.icon_gray}`
                    : icon;
                  return {
                    name: a.apiname!,
                    displayName: s?.localized_name || a.name || a.apiname!,
                    description: s?.localized_desc || a.description || "",
                    icon,
                    icongray,
                    hidden: Boolean(s?.hidden),
                    unlocked: a.achieved === 1,
                    unlockTime:
                      a.achieved === 1 && a.unlocktime ? a.unlocktime : null,
                  };
                });
            }
          }
        } catch {
          // Fall through to Community XML
        }
      }

      // 2. Community XML with redirect ?xml=1 preservation
      const url = `https://steamcommunity.com/profiles/${steamId64}/stats/${steamAppId}/?xml=1`;
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(8000),
      }).catch(() => null);
      if (res?.ok) {
        let xml = await res.text();
        if (
          !xml.includes("<achievement") &&
          res.url &&
          !res.url.includes("xml=1")
        ) {
          const retryUrl = res.url.includes("?")
            ? `${res.url}&xml=1`
            : `${res.url}?xml=1`;
          const retryRes = await fetch(retryUrl, {
            headers,
            signal: AbortSignal.timeout(8000),
          }).catch(() => null);
          if (retryRes?.ok) {
            xml = await retryRes.text();
          }
        }
        const parsed = parseSteamStatsXml(xml);
        if (parsed.length > 0) return parsed;
      }
    }
  } catch {
    // ignore
  }
  return [];
};

export const COMBINED_ACHIEVEMENTS_TIMEOUT_MS = 5_000;
