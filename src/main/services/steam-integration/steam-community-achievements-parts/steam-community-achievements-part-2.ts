import { decodeXmlText, parseSteamUnlockTimeText, iconHashFromUrl, isRecord, asTrimmedString, playerstatsPayload, throwCommunityHttpError, STEAM_COMMUNITY_ORIGIN } from "./steam-community-achievements-part-1";
import type { SteamCommunityHtmlUnlock, SteamGameAchievementSchemaItem } from "./steam-community-achievements-part-1";

export const parseSteamCommunityAchievementHtml = (
  html: string,
  timeZoneOffsetSeconds = 0
): SteamCommunityHtmlUnlock[] => {
  const chunks = html.split(/<div(?=[^>]*\bachieveRow\b)/i).slice(1);

  return chunks.flatMap((chunk) => {
    const window = chunk.slice(0, 5000);
    const displayName = decodeXmlText(
      /<h3 class="ellipsis">([\s\S]*?)<\/h3>/i.exec(window)?.[1] ?? ""
    );
    const unlockText = /<div class="achieveUnlockTime">([\s\S]*?)<\/div>/i.exec(
      window
    )?.[1];
    if (!displayName || !unlockText) return [];

    const unlockTime = parseSteamUnlockTimeText(
      unlockText.replaceAll(/<br\s*\/?>/gi, " "),
      timeZoneOffsetSeconds
    );
    if (!unlockTime) return [];

    const imageSrc = /<img[^>]+src="([^"]+)"/i.exec(window)?.[1] ?? "";

    return [
      {
        displayName,
        description: decodeXmlText(
          /<h5>([\s\S]*?)<\/h5>/i.exec(window)?.[1] ?? ""
        ),
        iconHash: iconHashFromUrl(imageSrc),
        unlockTime,
      },
    ];
  });
};

export const parseSteamGameAchievementSchema = (
  payload: unknown
): SteamGameAchievementSchemaItem[] => {
  let root: Record<string, unknown> | null = null;
  if (isRecord(payload)) {
    root = isRecord(payload.response) ? payload.response : payload;
  }
  const achievements =
    root && Array.isArray(root.achievements) ? root.achievements : [];

  return achievements.flatMap((item) => {
    if (!isRecord(item)) return [];
    const internalName = asTrimmedString(item.internal_name);
    if (!internalName) return [];

    const icon = asTrimmedString(item.icon) || asTrimmedString(item.icon_gray);
    return [
      {
        internalName,
        localizedName: asTrimmedString(item.localized_name),
        localizedDesc: asTrimmedString(item.localized_desc),
        icon,
        iconHash: iconHashFromUrl(icon),
        hidden: Boolean(item.hidden),
      },
    ];
  });
};

export const mapCommunityHtmlToPlayerstats = (
  unlocks: SteamCommunityHtmlUnlock[],
  schema: SteamGameAchievementSchemaItem[]
) => {
  const used = new Set<string>();

  return playerstatsPayload(
    unlocks.flatMap((unlock) => {
      const byIcon = unlock.iconHash
        ? schema.find(
            (item) =>
              item.iconHash === unlock.iconHash && !used.has(item.internalName)
          )
        : undefined;
      const byName =
        byIcon ??
        schema.find(
          (item) =>
            item.localizedName === unlock.displayName &&
            !used.has(item.internalName)
        );
      const byDesc =
        byName ??
        (unlock.description
          ? schema.find(
              (item) =>
                item.localizedDesc === unlock.description &&
                !used.has(item.internalName)
            )
          : undefined);

      if (!byDesc) return [];
      used.add(byDesc.internalName);

      return [
        {
          apiname: byDesc.internalName,
          achieved: 1,
          unlocktime: Math.trunc(Date.parse(unlock.unlockTime) / 1000),
        },
      ];
    })
  );
};

export const readResponseText = async (response: Response) => {
  const body = await response.text();
  if (!response.ok) {
    const retryAfter = response.headers.get("retry-after")?.trim();
    const retryAfterSeconds =
      retryAfter && /^\d+$/.test(retryAfter)
        ? Number.parseInt(retryAfter, 10)
        : null;

    throwCommunityHttpError(response.status, body, retryAfterSeconds);
  }
  return body;
};

export const steamCommunityStatsXmlUrl = (
  steamId64: string,
  steamAppId: string
) =>
  `${STEAM_COMMUNITY_ORIGIN}/profiles/${steamId64}/stats/${steamAppId}/?xml=1`;

export const steamCommunityStatsHtmlUrl = (
  steamId64: string,
  steamAppId: string
) =>
  `${STEAM_COMMUNITY_ORIGIN}/profiles/${steamId64}/stats/${steamAppId}/achievements?l=english`;

export const steamCommunityOwnerStatsHtmlUrl = (steamAppId: string) =>
  `${STEAM_COMMUNITY_ORIGIN}/my/stats/${steamAppId}`;

export const steamCommunityStatsXmlUrlForPage = (pageUrl: string) => {
  const url = new URL(pageUrl);
  url.search = "?xml=1";
  url.hash = "";
  if (!url.pathname.endsWith("/")) url.pathname = `${url.pathname}/`;
  return url.toString();
};

export const catalogueFromSteamSchema = (
  steamAppId: string,
  payload: unknown
) =>
  parseSteamGameAchievementSchema(payload).map((item) => {
    const icon = steamAchievementIconUrl(steamAppId, item.icon);
    return {
      name: item.internalName,
      displayName: item.localizedName || item.internalName,
      description: item.localizedDesc || undefined,
      icon,
      icongray: icon,
      hidden: item.hidden,
    };
  });

export const steamAchievementIconUrl = (steamAppId: string, icon: string) => {
  if (!icon) return "";
  if (/^https?:\/\//i.test(icon)) return icon;
  const file = icon.includes(".") ? icon : `${icon}.jpg`;
  return `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/${steamAppId}/${file}`;
};
