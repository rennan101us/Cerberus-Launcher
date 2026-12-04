import type { CatalogueGameIdentity, ShopAssets, ShopDetails, ShopDetailsWithAssets, SteamMovie, SteamScreenshot } from "@types";
import { gamesShopAssetsSublevel, gamesShopCacheSublevel, gamesSublevel, levelKeys } from "@main/level";
import { getSteamAppDetails, logger } from "@main/services";
import { NxCompatibilityService } from "@main/services/nxnative/nx-compatibility-service";
import { IgdbService } from "@main/services/igdb-service";
import { applyArtworkToAssets } from "../artwork-assets-helper";
import { formatMsUri } from "./cloud-game-shop-details-part-1";
import type { MsStoreLocalizedProperties, MsStoreProduct } from "./cloud-game-shop-details-part-1";

export async function getCloudGameShopDetails(
  objectId: string,
  shop: "xbox" | "luna" | "geforce_now",
  language: string,
  options?: { artworkIdentity?: CatalogueGameIdentity }
): Promise<ShopDetailsWithAssets> {
  const cacheKey = levelKeys.gameShopCacheItem(shop, objectId, language);
  const cachedDetails = await gamesShopCacheSublevel
    .get(cacheKey)
    .catch(() => undefined);

  const gameKey = levelKeys.game(shop, objectId);
  const [storedGame, cachedAssets] = await Promise.all([
    gamesSublevel.get(gameKey).catch(() => undefined),
    gamesShopAssetsSublevel.get(gameKey).catch(() => undefined),
  ]);

  if (cachedDetails) {
    return {
      ...cachedDetails,
      assets: await applyArtworkToAssets(
        shop,
        objectId,
        cachedAssets ?? null,
        options?.artworkIdentity
      ),
    };
  }

  let msProps: MsStoreLocalizedProperties | undefined = undefined;
  if (shop === "xbox") {
    try {
      const market = language.toLowerCase().includes("br") ? "BR" : "US";
      const res = await fetch(
        `https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${encodeURIComponent(objectId)}&market=${market}&languages=${encodeURIComponent(language)}`,
        { headers: { "User-Agent": "CerberusLauncher/1.0" } }
      );
      if (res.ok) {
        const data = (await res.json()) as { Products?: MsStoreProduct[] };
        msProps = data.Products?.[0]?.LocalizedProperties?.[0];
      }
    } catch (err) {
      logger.warn(`[CloudDetails] MS Store query failed for ${objectId}`, err);
    }
  }

  const msImages = msProps?.Images || [];
  const msVideos = msProps?.Videos || [];

  const msScreenshots: SteamScreenshot[] = msImages
    .filter((img) => img.ImagePurpose === "Screenshot" && img.Uri)
    .map((img, idx) => ({
      id: idx,
      path_thumbnail: formatMsUri(img.Uri),
      path_full: formatMsUri(img.Uri),
    }));

  const msMovies: SteamMovie[] = msVideos
    .filter((v) => v.Uri)
    .map((v, idx) => ({
      id: idx,
      name: v.VideoPurpose || "Trailer",
      thumbnail: formatMsUri(v.PreviewImagePolicy?.Uri || msImages[0]?.Uri),
      mp4: { max: formatMsUri(v.Uri), "480": formatMsUri(v.Uri) },
      highlight: idx === 0,
    }));

  const msHero = formatMsUri(
    msImages.find(
      (img) =>
        img.ImagePurpose === "SuperHeroArt" ||
        img.ImagePurpose === "TitledHeroArt" ||
        img.ImagePurpose === "FeaturePromotionalArt"
    )?.Uri
  );
  const msPoster = formatMsUri(
    msImages.find(
      (img) =>
        img.ImagePurpose === "BoxArt" ||
        img.ImagePurpose === "Poster" ||
        img.ImagePurpose === "Tile"
    )?.Uri
  );
  const msLogo = formatMsUri(
    msImages.find((img) => img.ImagePurpose === "Logo")?.Uri
  );

  const displayName =
    storedGame?.title ??
    cachedAssets?.title ??
    msProps?.ProductTitle?.trim() ??
    `${shop === "xbox" ? "Xbox" : "Amazon Luna"} Game ${objectId}`;

  const [verifiedSteamAppId, igdbDetails] = await Promise.all([
    NxCompatibilityService.findVerifiedSteamAppId(displayName).catch(() => null),
    IgdbService.fetchGameDetailsByTitle(displayName, "any").catch(() => null),
  ]);

  let steamDetails: ShopDetails | null = null;
  let steamAssets: ShopAssets | undefined;
  if (verifiedSteamAppId) {
    const [fetchedSteamDetails, fetchedSteamAssets] = await Promise.all([
      getSteamAppDetails(verifiedSteamAppId, language).catch(() => null),
      gamesShopAssetsSublevel
        .get(levelKeys.game("steam", verifiedSteamAppId))
        .catch(() => undefined),
    ]);
    steamDetails = fetchedSteamDetails ?? null;
    steamAssets = fetchedSteamAssets;
  }

  const coverUrl =
    igdbDetails?.coverUrl ??
    steamAssets?.coverImageUrl ??
    (msPoster || null) ??
    cachedAssets?.coverImageUrl ??
    cachedAssets?.libraryImageUrl ??
    storedGame?.iconUrl ??
    null;

  const heroUrl =
    steamAssets?.libraryHeroImageUrl ??
    igdbDetails?.heroUrl ??
    (msHero || null) ??
    cachedAssets?.libraryHeroImageUrl ??
    storedGame?.libraryHeroImageUrl ??
    coverUrl;

  const logoUrl =
    cachedAssets?.logoImageUrl ??
    steamAssets?.logoImageUrl ??
    (msLogo || null) ??
    null;

  const iconUrl =
    igdbDetails?.coverUrl ??
    steamAssets?.iconUrl ??
    (msLogo || null) ??
    coverUrl ??
    cachedAssets?.iconUrl ??
    storedGame?.iconUrl ??
    null;

  const assets: ShopAssets = {
    objectId,
    shop,
    title: displayName,
    iconUrl,
    libraryImageUrl: coverUrl,
    libraryHeroImageUrl: heroUrl,
    logoImageUrl: logoUrl,
    logoPosition: cachedAssets?.logoPosition ?? steamAssets?.logoPosition ?? null,
    coverImageUrl: coverUrl,
    downloadSources: [],
  };

  const screenshots =
    steamDetails?.screenshots && steamDetails.screenshots.length > 0
      ? steamDetails.screenshots
      : msScreenshots.length > 0
        ? msScreenshots
        : (igdbDetails?.screenshots ?? []);

  const movies =
    steamDetails?.movies && steamDetails.movies.length > 0
      ? steamDetails.movies
      : msMovies.length > 0
        ? msMovies
        : (igdbDetails?.movies ?? []);

  const aboutTheGame =
    steamDetails?.about_the_game ||
    (msProps?.ProductDescription
      ? `<p>${msProps.ProductDescription.replace(/\n\n/g, "</p><p>").replace(/\n/g, "<br/>")}</p>`
      : null) ||
    igdbDetails?.aboutHtml ||
    `<p>${displayName}</p>`;

  const shortDescription =
    steamDetails?.short_description ||
    msProps?.ShortDescription ||
    igdbDetails?.summary ||
    displayName;

  const cloudServiceName = shop === "xbox" ? "Xbox Cloud Gaming" : "Amazon Luna";

  const details: ShopDetails = {
    objectId,
    steam_appid: verifiedSteamAppId ? Number(verifiedSteamAppId) : 0,
    name: displayName,
    about_the_game: aboutTheGame,
    short_description: shortDescription,
    detailed_description: steamDetails?.detailed_description || aboutTheGame,
    supported_languages:
      steamDetails?.supported_languages ||
      igdbDetails?.supportedLanguages ||
      "Português (Brasil), Inglês",
    publishers:
      steamDetails?.publishers?.length
        ? steamDetails.publishers
        : msProps?.PublisherName
          ? [msProps.PublisherName]
          : igdbDetails?.publishers?.length
            ? igdbDetails.publishers
            : [shop === "xbox" ? "Xbox Game Studios" : "Amazon Games"],
    developers:
      steamDetails?.developers?.length
        ? steamDetails.developers
        : msProps?.DeveloperName
          ? [msProps.DeveloperName]
          : igdbDetails?.developers?.length
            ? igdbDetails.developers
            : [],
    genres:
      steamDetails?.genres?.length
        ? steamDetails.genres
        : igdbDetails?.genres?.length
          ? igdbDetails.genres
          : [],
    screenshots,
    movies,
    pc_requirements: {
      minimum: `<strong>Nuvem:</strong> Executado via streaming na nuvem (${cloudServiceName}). Requer conexão estável com a internet (15+ Mbps).`,
      recommended: `<strong>Nuvem:</strong> Conexão de internet via cabo ou Wi-Fi 5GHz (25+ Mbps) e controle compatível.`,
    },
    mac_requirements: { minimum: "", recommended: "" },
    linux_requirements: { minimum: "", recommended: "" },
    release_date: steamDetails?.release_date?.date
      ? steamDetails.release_date
      : {
          coming_soon: false,
          date: igdbDetails?.releaseDate ?? "",
        },
    content_descriptors: steamDetails?.content_descriptors ?? {
      ids: [],
    },
  };

  await Promise.all([
    gamesShopCacheSublevel.put(cacheKey, details).catch(() => {}),
    gamesShopAssetsSublevel
      .put(gameKey, {
        ...assets,
        updatedAt: Date.now(),
      })
      .catch(() => {}),
    storedGame && (heroUrl || logoUrl)
      ? gamesSublevel
          .put(gameKey, {
            ...storedGame,
            libraryHeroImageUrl: heroUrl ?? storedGame.libraryHeroImageUrl,
            logoImageUrl: logoUrl ?? storedGame.logoImageUrl,
            iconUrl: iconUrl ?? storedGame.iconUrl,
          })
          .catch(() => {})
      : Promise.resolve(),
  ]);

  return {
    ...details,
    assets: await applyArtworkToAssets(
      shop,
      objectId,
      assets,
      options?.artworkIdentity
    ),
  };
}
