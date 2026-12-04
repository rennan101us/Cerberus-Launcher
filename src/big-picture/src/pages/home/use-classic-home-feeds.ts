import { useCallback, useEffect, useState } from "react";
import type { EpicFreeGame, ShopAssets, Steam250Game } from "@types";

export interface ClassicHomeFeeds {
  steamFeatured: ShopAssets[];
  epicFree: ShopAssets[];
  epicFreeUrls: Record<string, string>;
  steamNewReleases: ShopAssets[];
  steamTopSellers: ShopAssets[];
  steamComingSoon: ShopAssets[];
  dodiRepacks: ShopAssets[];
  steamConcurrentPlayers: ShopAssets[];
  steamMostPlayed: ShopAssets[];
  steam250Top: ShopAssets[];
  randomGame: Steam250Game | null;
}

function sanitizeFeedList(items: unknown): ShopAssets[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const result: ShopAssets[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Partial<ShopAssets>;
    if (!item.objectId || !item.shop || !item.title) continue;
    // Remove jogos sintéticos sem página de detalhes/download (ex: dodi- sem steamAppId)
    if (item.shop === "custom" && String(item.objectId).startsWith("dodi-")) {
      continue;
    }
    const key = `${item.shop}:${item.objectId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item as ShopAssets);
  }
  return result;
}

function epicFreeToShopAssets(item: EpicFreeGame): ShopAssets | null {
  if (!item || typeof item !== "object" || !item.title) return null;
  const raw = item as EpicFreeGame & {
    id?: string;
    objectId?: string;
    imageUrl?: string;
    coverImageUrl?: string;
  };
  const objectId = raw.objectId || raw.id;
  if (!objectId) return null;
  const image = raw.coverImageUrl || raw.imageUrl || "";
  return {
    objectId: String(objectId),
    shop: "epic",
    title: item.title,
    coverImageUrl: image,
    libraryImageUrl: image,
    libraryHeroImageUrl: image,
    iconUrl: image,
    logoImageUrl: null,
    logoPosition: null,
    downloadSources: [],
  };
}

export function useClassicHomeFeeds() {
  const [feeds, setFeeds] = useState<ClassicHomeFeeds>({
    steamFeatured: [],
    epicFree: [],
    epicFreeUrls: {},
    steamNewReleases: [],
    steamTopSellers: [],
    steamComingSoon: [],
    dodiRepacks: [],
    steamConcurrentPlayers: [],
    steamMostPlayed: [],
    steam250Top: [],
    randomGame: null,
  });

  const refreshRandomGame = useCallback(() => {
    window.electron
      ?.getRandomGame?.()
      .then((game) => {
        if (game) {
          setFeeds((prev) => ({ ...prev, randomGame: game }));
        }
      })
      .catch(() => {});
  }, []);

  // Carregamento progressivo: cada feed aparece assim que responde, sem travar a Home
  useEffect(() => {
    let active = true;

    const load = <K extends keyof ClassicHomeFeeds>(
      key: K,
      promise: Promise<unknown> | undefined,
      transform: (data: unknown) => ClassicHomeFeeds[K]
    ) => {
      if (!promise) return;
      promise
        .then((data) => {
          if (!active) return;
          setFeeds((prev) => ({ ...prev, [key]: transform(data) }));
        })
        .catch(() => {});
    };

    load("steamFeatured", window.electron?.getSteamFeeds?.("featured"), sanitizeFeedList);
    load("steamNewReleases", window.electron?.getSteamFeeds?.("new_releases"), sanitizeFeedList);
    load("steamTopSellers", window.electron?.getSteamFeeds?.("top_sellers"), sanitizeFeedList);
    load("steamComingSoon", window.electron?.getSteamFeeds?.("coming_soon"), sanitizeFeedList);
    window.electron
      ?.getEpicFreeGames?.()
      .then((raw) => {
        if (!active || !Array.isArray(raw)) return;
        const urlMap: Record<string, string> = {};
        const assets: ShopAssets[] = [];
        for (const item of raw as Array<
          EpicFreeGame & { id?: string; objectId?: string; storeUrl?: string }
        >) {
          const mapped = epicFreeToShopAssets(item);
          if (!mapped) continue;
          assets.push(mapped);
          if (item.storeUrl) {
            urlMap[mapped.objectId] = item.storeUrl;
          }
        }
        setFeeds((prev) => ({
          ...prev,
          epicFree: sanitizeFeedList(assets),
          epicFreeUrls: urlMap,
        }));
      })
      .catch(() => {});
    load("steamConcurrentPlayers", window.electron?.getSteamFeeds?.("concurrent_players"), sanitizeFeedList);
    load("steamMostPlayed", window.electron?.getSteamFeeds?.("most_played"), sanitizeFeedList);
    load("steam250Top", window.electron?.getSteamFeeds?.("steam250_top"), sanitizeFeedList);
    load("dodiRepacks", window.electron?.getDodiFeed?.(), sanitizeFeedList);
    load("randomGame", window.electron?.getRandomGame?.(), (g) => (g as Steam250Game) ?? null);

    return () => {
      active = false;
    };
  }, []);

  return { feeds, refreshRandomGame };
}
