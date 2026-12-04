import { readResponseText, steamCommunityStatsXmlUrl, steamCommunityStatsXmlUrlForPage, parseSteamCommunityAchievementHtml, parseSteamGameAchievementSchema, mapCommunityHtmlToPlayerstats, steamCommunityStatsHtmlUrl, steamCommunityOwnerStatsHtmlUrl } from "./steam-community-achievements-part-2";
import { isSteamCommunityLoginUrl, throwCommunitySessionRequired, isSteamCommunityPlayerstatsXml, isSteamCommunityPrivateStatsXml, parseSteamCommunityAchievementsXml, playerstatsPayload } from "./steam-community-achievements-part-1";

export const fetchSteamCommunityPlayerAchievements = async ({
  steamId64,
  steamAppId,
  signal,
  communityFetch = fetch,
  loadSchema,
  timeZoneOffsetSeconds = 0,
}: {
  steamId64: string;
  steamAppId: string;
  signal?: AbortSignal;
  communityFetch?: typeof fetch;
  loadSchema: (steamAppId: string) => Promise<unknown>;
  timeZoneOffsetSeconds?: number;
}): Promise<unknown> => {
  const readPage = async (url: string) => {
    const response = await communityFetch(url, { signal, redirect: "follow" });
    const body = await readResponseText(response);
    if (isSteamCommunityLoginUrl(response.url)) {
      throwCommunitySessionRequired();
    }
    return { body, url: response.url || url };
  };

  const readHtml = async (url: string) => (await readPage(url)).body;

  const readPlayerstatsXml = async () => {
    const page = await readPage(
      steamCommunityStatsXmlUrl(steamId64, steamAppId)
    );
    if (isSteamCommunityPlayerstatsXml(page.body)) return page.body;

    const redirectedXmlUrl = steamCommunityStatsXmlUrlForPage(page.url);
    if (redirectedXmlUrl === page.url) return page.body;

    return (await readPage(redirectedXmlUrl)).body;
  };

  const mapUnlocks = async (htmlBody: string) => {
    const unlocks = parseSteamCommunityAchievementHtml(
      htmlBody,
      timeZoneOffsetSeconds
    );
    if (unlocks.length === 0) return null;
    const schema = parseSteamGameAchievementSchema(
      await loadSchema(steamAppId)
    );
    return mapCommunityHtmlToPlayerstats(unlocks, schema);
  };

  const xmlBody = await readPlayerstatsXml();
  if (
    isSteamCommunityPlayerstatsXml(xmlBody) &&
    !isSteamCommunityPrivateStatsXml(xmlBody)
  ) {
    return parseSteamCommunityAchievementsXml(xmlBody);
  }

  const profileHtml = await readHtml(
    steamCommunityStatsHtmlUrl(steamId64, steamAppId)
  );
  const fromProfile = await mapUnlocks(profileHtml);
  if (fromProfile) return fromProfile;

  const ownerHtml = await readHtml(steamCommunityOwnerStatsHtmlUrl(steamAppId));
  const fromOwner = await mapUnlocks(ownerHtml);
  if (fromOwner) return fromOwner;

  return playerstatsPayload([]);
};
