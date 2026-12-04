import type { GameAssetsOptions, GameShop, ShopAssets } from "@types";
import { HydraApi } from "@main/services";
import { cerberusCatalogApi } from "@main/services/cerberus-catalog/cerberus-catalog-api";
import { gamesShopAssetsSublevel, gamesSublevel, levelKeys } from "@main/level";
import { NxArtworkService } from "@main/services/nxnative/nx-artwork-service";
import { NxCompatibilityService } from "@main/services/nxnative/nx-compatibility-service";
import { IgdbService } from "@main/services/igdb-service";
import { MacNativeCatalogueService } from "@main/services/mac-native/mac-native-catalogue-service";
import { ExclusiveRepacksSourceService } from "@main/services/pc-port/pc-port-source-service";
import { resolveEpicDefaultArtwork } from "@main/services/game-artwork";
import {
  applyArtworkSelection,
  LOCAL_CACHE_EXPIRATION,
} from "./get-game-assets-part-1";

export const getGameAssets = async (
  objectId: string,
  shop: GameShop,
  options?: GameAssetsOptions
) => {
  if (shop === "custom") {
    return null;
  }

  const gameKey = levelKeys.game(shop, objectId);
  const artworkIdentity = options?.artworkIdentity ?? { shop, objectId };
  const artworkKey = levelKeys.game(
    artworkIdentity.shop,
    artworkIdentity.objectId
  );
  const cachedAssets = await gamesShopAssetsSublevel.get(gameKey);

  if (shop === "pc_port") {
    const [storedGame, portItem] = await Promise.all([
      gamesSublevel.get(gameKey).catch(() => undefined),
      ExclusiveRepacksSourceService.getItemById(objectId).catch(() => null),
    ]);
    const title =
      portItem?.title ?? cachedAssets?.title ?? storedGame?.title ?? objectId;
    const igdb = await IgdbService.fetchGameDetailsByTitle(title, "any").catch(
      () => null
    );

    const coverUrl =
      igdb?.coverUrl ??
      portItem?.coverUrl ??
      cachedAssets?.coverImageUrl ??
      storedGame?.iconUrl ??
      null;
    const heroUrl =
      igdb?.heroUrl ??
      portItem?.coverUrl ??
      cachedAssets?.libraryHeroImageUrl ??
      coverUrl;
    const iconUrl = coverUrl ?? cachedAssets?.iconUrl ?? null;

    const merged: ShopAssets = {
      objectId,
      shop,
      title,
      iconUrl,
      libraryImageUrl: coverUrl ?? iconUrl,
      libraryHeroImageUrl: heroUrl,
      logoImageUrl: cachedAssets?.logoImageUrl ?? null,
      logoPosition: cachedAssets?.logoPosition ?? null,
      coverImageUrl: coverUrl,
      downloadSources: portItem?.sourceName
        ? [portItem.sourceName]
        : (cachedAssets?.downloadSources ?? []),
    };

    if (coverUrl || heroUrl) {
      await gamesShopAssetsSublevel
        .put(gameKey, { ...merged, updatedAt: Date.now() })
        .catch(() => {});
    }

    return applyArtworkSelection(artworkKey, merged);
  }

  if (shop === "mac_native") {
    const [storedGame, macItem] = await Promise.all([
      gamesSublevel.get(gameKey).catch(() => undefined),
      MacNativeCatalogueService.getItemByObjectId(objectId).catch(() => null),
    ]);
    const title =
      macItem?.title ?? cachedAssets?.title ?? storedGame?.title ?? objectId;
    const igdb = await IgdbService.fetchGameDetailsByTitle(
      title,
      "mac_native"
    ).catch(() => null);

    const coverUrl =
      igdb?.coverUrl ??
      macItem?.coverUrl ??
      cachedAssets?.coverImageUrl ??
      storedGame?.iconUrl ??
      null;
    const heroUrl =
      igdb?.heroUrl ??
      macItem?.coverUrl ??
      cachedAssets?.libraryHeroImageUrl ??
      coverUrl;
    const iconUrl =
      macItem?.iconUrl ?? coverUrl ?? cachedAssets?.iconUrl ?? null;

    const merged: ShopAssets = {
      objectId,
      shop,
      title,
      iconUrl,
      libraryImageUrl: coverUrl ?? iconUrl,
      libraryHeroImageUrl: heroUrl,
      logoImageUrl: cachedAssets?.logoImageUrl ?? null,
      logoPosition: cachedAssets?.logoPosition ?? null,
      coverImageUrl: coverUrl,
      downloadSources:
        macItem?.sources.map((s) => s.sourceLabel) ??
        cachedAssets?.downloadSources ??
        [],
    };

    if (coverUrl || heroUrl) {
      await gamesShopAssetsSublevel
        .put(gameKey, { ...merged, updatedAt: Date.now() })
        .catch(() => {});
    }

    return applyArtworkSelection(artworkKey, merged);
  }

  if (shop === "switch1" || shop === "switch2") {
    const storedGame = await gamesSublevel.get(gameKey).catch(() => undefined);
    const isHexId = (val?: string | null) =>
      !val || val === objectId || /^[0-9a-f]{16}$/i.test(val.trim());
    const canonicalTitle = await NxCompatibilityService.resolveCanonicalTitle(
      storedGame?.switchTitleId ?? objectId,
      storedGame?.title ?? cachedAssets?.title ?? objectId
    );
    const title =
      (!isHexId(cachedAssets?.title) ? cachedAssets?.title : null) ??
      (!isHexId(storedGame?.title) ? storedGame?.title : null) ??
      canonicalTitle ??
      objectId;
    const query = {
      titleId: storedGame?.switchTitleId ?? objectId,
      title,
      switchPortedAppPath: storedGame?.switchPortedAppPath ?? null,
      switchPortedIpaPath: storedGame?.switchPortedIpaPath ?? null,
      objectId,
    };
    const [resolvedCover, resolvedHero] = await Promise.all([
      NxArtworkService.resolveCoverForGame(query),
      NxArtworkService.resolveHeroForGame(query),
    ]);

    let igdbCover: string | null = null;
    let igdbHero: string | null = null;
    if (!resolvedCover || !resolvedHero) {
      const igdb = await IgdbService.fetchGameDetailsByTitle(
        title,
        shop === "switch2" ? "switch2" : "switch1"
      ).catch(() => null);
      igdbCover = igdb?.coverUrl ?? null;
      igdbHero = igdb?.heroUrl ?? null;
    }

    const iconUrl =
      resolvedCover ??
      igdbCover ??
      cachedAssets?.iconUrl ??
      storedGame?.iconUrl ??
      null;
    const heroUrl =
      resolvedHero ??
      igdbHero ??
      resolvedCover ??
      igdbCover ??
      cachedAssets?.libraryHeroImageUrl ??
      storedGame?.libraryHeroImageUrl ??
      null;
    const coverUrl =
      resolvedCover ??
      igdbCover ??
      cachedAssets?.coverImageUrl ??
      storedGame?.iconUrl ??
      heroUrl;

    const merged: ShopAssets | null =
      cachedAssets || iconUrl || heroUrl
        ? {
            objectId,
            shop,
            title,
            iconUrl,
            libraryImageUrl: coverUrl,
            libraryHeroImageUrl: heroUrl,
            logoImageUrl: cachedAssets?.logoImageUrl ?? null,
            logoPosition: cachedAssets?.logoPosition ?? null,
            coverImageUrl: coverUrl,
            downloadSources: cachedAssets?.downloadSources ?? [],
          }
        : null;

    return merged ? applyArtworkSelection(artworkKey, merged) : null;
  }

  if (shop === "gog") {
    const storedGame = await gamesSublevel.get(gameKey).catch(() => undefined);
    const title = cachedAssets?.title ?? storedGame?.title ?? objectId;

    let coverUrl =
      cachedAssets?.coverImageUrl ??
      storedGame?.coverImageUrl ??
      storedGame?.libraryImageUrl ??
      null;
    let heroUrl =
      cachedAssets?.libraryHeroImageUrl ??
      storedGame?.libraryHeroImageUrl ??
      null;
    let iconUrl =
      cachedAssets?.iconUrl ?? storedGame?.iconUrl ?? coverUrl ?? null;

    const isSuspiciousCover =
      !coverUrl ||
      coverUrl.includes("_glcid_") ||
      (coverUrl.includes("images.gog.com") && !coverUrl.includes("/"));

    if (isSuspiciousCover || !heroUrl) {
      const steamAppId = await NxCompatibilityService.findVerifiedSteamAppId(
        title
      ).catch(() => null);
      if (steamAppId) {
        coverUrl = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/library_600x900.jpg`;
        heroUrl = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/library_hero.jpg`;
        iconUrl =
          iconUrl ??
          `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/logo.png`;
      }
    }

    if (!coverUrl || !heroUrl || !iconUrl) {
      const igdb = await IgdbService.fetchGameDetailsByTitle(
        title,
        "any"
      ).catch(() => null);
      if (igdb) {
        coverUrl = coverUrl ?? igdb.coverUrl ?? null;
        heroUrl = heroUrl ?? igdb.heroUrl ?? coverUrl;
        iconUrl = iconUrl ?? igdb.coverUrl ?? null;
      }
    }

    const merged: ShopAssets = {
      objectId,
      shop: "gog",
      title,
      iconUrl: iconUrl ?? coverUrl,
      libraryImageUrl: coverUrl ?? iconUrl,
      libraryHeroImageUrl: heroUrl ?? coverUrl,
      logoImageUrl: cachedAssets?.logoImageUrl ?? null,
      logoPosition: cachedAssets?.logoPosition ?? null,
      coverImageUrl: coverUrl,
      downloadSources: cachedAssets?.downloadSources ?? [],
    };

    if (coverUrl || heroUrl) {
      await gamesShopAssetsSublevel
        .put(gameKey, {
          ...merged,
          updatedAt: Date.now(),
        })
        .catch(() => {});

      if (storedGame && (!storedGame.coverImageUrl || isSuspiciousCover)) {
        await gamesSublevel
          .put(gameKey, {
            ...storedGame,
            coverImageUrl: coverUrl,
            libraryImageUrl: coverUrl ?? iconUrl,
            libraryHeroImageUrl: heroUrl ?? coverUrl,
          })
          .catch(() => {});
      }
    }

    if (coverUrl || heroUrl) {
      await gamesShopAssetsSublevel
        .put(gameKey, { ...merged, updatedAt: Date.now() })
        .catch(() => {});
    }

    return applyArtworkSelection(artworkKey, merged);
  }

  if (options?.cacheOnly) {
    return cachedAssets
      ? applyArtworkSelection(artworkKey, cachedAssets)
      : null;
  }

  if (
    !options?.forceFresh &&
    cachedAssets &&
    cachedAssets.updatedAt + LOCAL_CACHE_EXPIRATION > Date.now()
  ) {
    if (shop !== "epic") return applyArtworkSelection(artworkKey, cachedAssets);
    const resolved = await resolveEpicDefaultArtwork(
      cachedAssets,
      cachedAssets
    );
    await gamesShopAssetsSublevel.put(gameKey, {
      ...resolved,
      updatedAt: cachedAssets.updatedAt,
    });
    return applyArtworkSelection(artworkKey, resolved);
  }

  return HydraApi.get<ShopAssets | null>(
    `/games/${shop}/${objectId}/assets`,
    null,
    {
      needsAuth: false,
    }
  )
    .catch(async () => {
      if (shop !== "steam") return null;
      const hybridAssets = await cerberusCatalogApi.getSteamAssets(objectId);
      const fallback: ShopAssets = {
        objectId,
        shop: "steam",
        title: cachedAssets?.title ?? "",
        iconUrl: cachedAssets?.iconUrl ?? null,
        libraryImageUrl: hybridAssets.coverImageUrl,
        libraryHeroImageUrl: hybridAssets.libraryHeroImageUrl,
        logoImageUrl: hybridAssets.logoImageUrl,
        logoPosition: cachedAssets?.logoPosition ?? null,
        coverImageUrl: hybridAssets.coverImageUrl,
        downloadSources: cachedAssets?.downloadSources ?? [],
      };
      return fallback;
    })
    .then(async (assets) => {
      if (!assets) return null;
      if (shop === "epic")
        assets = await resolveEpicDefaultArtwork(
          assets,
          options?.forceFresh ? null : cachedAssets
        );

      const shouldPreserveTitle =
        !options?.forceFresh &&
        cachedAssets?.title &&
        cachedAssets.title !== assets.title;

      await gamesShopAssetsSublevel.put(gameKey, {
        ...assets,
        title: shouldPreserveTitle ? cachedAssets.title : assets.title,
        updatedAt: Date.now(),
      });

      return applyArtworkSelection(artworkKey, assets);
    });
};
