import type { TrendingGame } from "@types";
import { useEffect, useState } from "react";
import { IS_DESKTOP } from "../../../constants";
import { mergeHeroFeeds } from "@renderer/components/hero/hero-feeds";

export function useFeaturedGame() {
  const [slides, setSlides] = useState<TrendingGame[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!IS_DESKTOP) {
      setSlides([]);
      return;
    }

    let isMounted = true;
    setIsLoading(true);

    Promise.all([
      window.electron?.getSkidrowTrending?.("monthly").catch(() => []) ?? [],
      window.electron?.getSteamHeroFeed?.("most_played").catch(() => []) ?? [],
      window.electron?.getSteamHeroFeed?.("trending").catch(() => []) ?? [],
    ])
      .then(([skidrow, mostPlayed, trending]) => {
        if (!isMounted) return;
        const merged = mergeHeroFeeds({
          skidrow: Array.isArray(skidrow) ? skidrow : [],
          most_played: Array.isArray(mostPlayed) ? mostPlayed : [],
          trending: Array.isArray(trending) ? trending : [],
        });
        const mapped: TrendingGame[] = merged.map((slide) => ({
          objectId: slide.objectId,
          shop: slide.shop,
          title: slide.title,
          description: "",
          uri: "",
          background: slide.images[0] || "",
          logo: "",
          coverImageUrl: slide.images[0] || "",
          libraryImageUrl: slide.images[0] || "",
          libraryHeroImageUrl: slide.images[0] || "",
          iconUrl: slide.images[0] || "",
          logoImageUrl: null,
          logoPosition: null,
          downloadSources: [],
        }));
        setSlides(mapped);
        setActiveIndex(0);
      })
      .catch(() => {
        if (!isMounted) return;
        setSlides([]);
      })
      .finally(() => {
        if (!isMounted) return;
        setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const featuredGame = slides[activeIndex] ?? null;

  return {
    featuredGame,
    slides,
    activeIndex,
    setActiveIndex,
    isLoading,
  };
}
