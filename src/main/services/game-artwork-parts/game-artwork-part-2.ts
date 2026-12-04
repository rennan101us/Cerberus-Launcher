import type { ArtworkKind, ArtworkPage, GameShop, ShopAssets } from "@types";
import { composeEpicDefaultArtworkPages } from "@shared";
import { HydraApi } from "../hydra-api";
import { KIND_PARAMS, ARTWORK_PAGE_SIZE, emptyPage, preserveAvailableEpicArtwork, EPIC_ARTWORK_CACHE_DURATION_MS, epicArtworkRequests, PORTRAIT_GRID_DIMENSIONS, LANDSCAPE_GRID_DIMENSIONS, EPIC_DEFAULT_ARTWORK_LIMIT, EPIC_DEFAULT_ARTWORK_TIMEOUT_MS, resolveLargeEpicIcon } from "./game-artwork-part-1";
import type { ArtworkResponse, EpicArtworkType } from "./game-artwork-part-1";

export const fetchGameArtwork = async (
  shop: GameShop,
  objectId: string,
  kind: ArtworkKind,
  page = 0,
  parameters: Record<string, string> = {},
  timeout?: number,
  useDefaultDimensions = true
): Promise<ArtworkPage> => {
  const query: Record<string, string | number> = {
    ...KIND_PARAMS[kind],
    limit: ARTWORK_PAGE_SIZE,
    page,
    ...parameters,
  };
  if (!useDefaultDimensions) delete query.dimensions;
  const response = await HydraApi.getResponse<ArtworkResponse>(
    `/games/${shop}/${objectId}/artwork/${kind}`,
    query,
    {
      needsAuth: false,
      ...(timeout !== undefined && {
        timeout,
        signal: AbortSignal.timeout(timeout),
      }),
      validateStatus: (status) =>
        (status >= 200 && status < 300) || status === 404,
    }
  );

  if (response.status === 404) return emptyPage();
  if (
    timeout !== undefined &&
    (response.data?.success !== true || !Array.isArray(response.data.data))
  ) {
    throw new Error("Invalid Epic default artwork response");
  }

  const items = response.data?.data ?? [];

  return {
    items,
    cache: response.headers["x-hydra-cache"] === "stale" ? "stale" : "fresh",
    hasMore: items.length === ARTWORK_PAGE_SIZE,
  };
};

export async function resolveEpicDefaultArtwork(
  assets: ShopAssets,
  cached?: ShopAssets | null
): Promise<ShopAssets> {
  if (assets.shop !== "epic") return assets;
  const preserved = await preserveAvailableEpicArtwork(assets, cached);
  const now = Date.now();
  const isFresh = (type: EpicArtworkType) => {
    const timestamp = preserved.epicArtworkUpdatedAtByType?.[type];
    return (
      timestamp !== undefined &&
      timestamp <= now &&
      timestamp + EPIC_ARTWORK_CACHE_DURATION_MS > now
    );
  };
  if (
    ["icon", "portrait", "landscape"].every((type) =>
      isFresh(type as EpicArtworkType)
    )
  )
    return preserved;
  let pending = epicArtworkRequests.get(assets.objectId);
  if (!pending) {
    const defaults: Array<{
      type: EpicArtworkType;
      kind: ArtworkKind;
      parameters: Record<string, string>;
    }> = [
      {
        type: "icon",
        kind: "icons",
        parameters: {},
      },
      {
        type: "portrait",
        kind: "grids",
        parameters: { dimensions: PORTRAIT_GRID_DIMENSIONS, styles: "no_logo" },
      },
      {
        type: "landscape",
        kind: "grids",
        parameters: {
          dimensions: LANDSCAPE_GRID_DIMENSIONS,
          styles: "no_logo",
        },
      },
    ];
    const missing = defaults.filter(({ type }) => !isFresh(type));
    pending = Promise.allSettled(
      missing.map(async ({ type, kind, parameters }) => {
        const startedAt = Date.now();
        const query = {
          types: "static",
          limit: String(EPIC_DEFAULT_ARTWORK_LIMIT),
          humor: "false",
          epilepsy: "false",
          ...parameters,
        };
        const page = await fetchGameArtwork(
          "epic",
          assets.objectId,
          kind,
          0,
          query,
          EPIC_DEFAULT_ARTWORK_TIMEOUT_MS
        );
        if (
          kind !== "grids" ||
          page.items.some(
            (item) =>
              item.style === "no_logo" &&
              !item.nsfw &&
              !item.humor &&
              /^https:\/\//i.test(item.url) &&
              (type === "portrait"
                ? item.height > item.width
                : item.width > item.height)
          )
        )
          return page;
        // A game may only have no-logo grids outside the preferred dimensions.
        // Keep the style filter and let the resolver validate the aspect ratio.
        const fallback: Record<string, string> = {
          ...query,
          limit: String(ARTWORK_PAGE_SIZE),
        };
        delete fallback.dimensions;
        const remaining =
          EPIC_DEFAULT_ARTWORK_TIMEOUT_MS - (Date.now() - startedAt);
        if (remaining <= 0) throw new Error("Epic default artwork timed out");
        return fetchGameArtwork(
          "epic",
          assets.objectId,
          kind,
          0,
          fallback,
          remaining,
          false
        );
      })
    )
      .then((responses) => {
        const pages: Partial<Record<EpicArtworkType, ArtworkPage>> = {};
        responses.forEach((response, index) => {
          if (response.status === "fulfilled")
            pages[missing[index].type] = response.value;
        });
        return pages;
      })
      .finally(() => epicArtworkRequests.delete(assets.objectId));
    epicArtworkRequests.set(assets.objectId, pending);
  }
  const pages = await pending;
  return finishEpicDefaultArtwork(preserved, pages);
}

export async function finishEpicDefaultArtwork(
  preserved: ShopAssets,
  pages: Partial<Record<EpicArtworkType, ArtworkPage>>
) {
  const artwork = composeEpicDefaultArtworkPages(
    preserved,
    {
      ...(pages.icon && { icon: pages.icon.items }),
      ...(pages.portrait && { portrait: pages.portrait.items }),
      ...(pages.landscape && { landscape: pages.landscape.items }),
    },
    Date.now()
  );
  if (!pages.icon || artwork.iconUrl) return artwork;
  const icon = await resolveLargeEpicIcon(pages.icon.items);
  if (icon.url) artwork.iconUrl = icon.url;
  else if (icon.failed) {
    // A download failure must be retried rather than cached as absent for eight hours.
    artwork.iconUrl = preserved.iconUrl;
    if (artwork.epicArtworkUpdatedAtByType) {
      if (preserved.epicArtworkUpdatedAtByType?.icon !== undefined)
        artwork.epicArtworkUpdatedAtByType.icon =
          preserved.epicArtworkUpdatedAtByType.icon;
      else delete artwork.epicArtworkUpdatedAtByType.icon;
    }
  }
  return artwork;
}
