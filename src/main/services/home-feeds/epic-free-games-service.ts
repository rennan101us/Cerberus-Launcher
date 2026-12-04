import axios from "axios";
import type { EpicFreeGame } from "@types";

const log = {
  info: (msg: string) => console.log(`[INFO] ${msg}`),
  warn: (msg: string) => console.warn(`[WARN] ${msg}`),
  error: (msg: string) => console.error(`[ERROR] ${msg}`),
};

interface EpicPromotionOffer {
  startDate?: string;
  endDate?: string;
  discountSetting?: {
    discountType?: string;
    discountPercentage?: number;
  };
}

interface EpicCatalogElement {
  id: string;
  title: string;
  description?: string;
  namespace?: string;
  productSlug?: string | null;
  urlSlug?: string | null;
  catalogNs?: {
    mappings?: Array<{ pageSlug?: string; pageType?: string }>;
  };
  offerMappings?: Array<{ pageSlug?: string; pageType?: string }>;
  keyImages?: Array<{ type: string; url: string }>;
  price?: {
    totalPrice?: {
      discountPrice?: number;
      originalPrice?: number;
      fmtPrice?: {
        originalPrice?: string;
        discountPrice?: string;
      };
    };
  };
  promotions?: {
    promotionalOffers?: Array<{ promotionalOffers?: EpicPromotionOffer[] }>;
    upcomingPromotionalOffers?: Array<{
      promotionalOffers?: EpicPromotionOffer[];
    }>;
  };
}

class EpicFreeGamesServiceImpl {
  private cache: { data: EpicFreeGame[]; timestamp: number } | null = null;
  private readonly CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes

  public extractSlug(element: EpicCatalogElement): string {
    const mappingSlug =
      element.catalogNs?.mappings?.find((m) => m.pageSlug)?.pageSlug ||
      element.offerMappings?.find((m) => m.pageSlug)?.pageSlug;

    return mappingSlug || element.productSlug || element.urlSlug || element.id;
  }

  public mapElementToEpicFreeGame(
    element: EpicCatalogElement
  ): EpicFreeGame | null {
    const activeOffer =
      element.promotions?.promotionalOffers?.[0]?.promotionalOffers?.[0];
    const upcomingOffer =
      element.promotions?.upcomingPromotionalOffers?.[0]
        ?.promotionalOffers?.[0];

    const isFreeNow =
      Boolean(activeOffer) &&
      (activeOffer?.discountSetting?.discountPercentage === 0 ||
        element.price?.totalPrice?.discountPrice === 0);

    const isUpcoming = Boolean(upcomingOffer) && !isFreeNow;

    if (!isFreeNow && !isUpcoming) return null;

    const pageSlug = this.extractSlug(element);
    const storeUrl = `https://store.epicgames.com/pt-BR/p/${pageSlug}`;

    const tallImage = element.keyImages?.find(
      (img) =>
        img.type === "OfferImageTall" ||
        img.type === "DieselStoreFrontTall" ||
        img.type === "Thumbnail"
    )?.url;

    const wideImage = element.keyImages?.find(
      (img) =>
        img.type === "OfferImageWide" ||
        img.type === "DieselStoreFrontWide" ||
        img.type === "VaultClosed"
    )?.url;

    const originalPriceFormatted =
      element.price?.totalPrice?.fmtPrice?.originalPrice || undefined;

    return {
      objectId: element.id,
      shop: "epic",
      title: element.title,
      description: element.description || "",
      pageSlug,
      storeUrl,
      isFreeNow,
      isUpcoming,
      startDate: isFreeNow ? activeOffer?.startDate : upcomingOffer?.startDate,
      endDate: isFreeNow ? activeOffer?.endDate : upcomingOffer?.endDate,
      originalPriceFormatted,
      iconUrl: tallImage || wideImage || null,
      coverImageUrl: tallImage || wideImage || null,
      libraryHeroImageUrl: wideImage || tallImage || null,
      libraryImageUrl: tallImage || wideImage || null,
      logoImageUrl: null,
      logoPosition: null,
      downloadSources: [],
    };
  }

  public async getFreeGames(): Promise<EpicFreeGame[]> {
    const now = Date.now();
    if (this.cache && now - this.cache.timestamp < this.CACHE_TTL_MS) {
      return this.cache.data;
    }

    const endpoints = [
      "https://store-site-backend-static-ipv4.ak.epicgames.com/freeGamesPromotions?locale=pt-BR&country=BR&allowCountries=BR",
      "https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=pt-BR&country=BR&allowCountries=BR",
    ];

    let elements: EpicCatalogElement[] = [];

    for (const url of endpoints) {
      try {
        const response = await axios.get(url, {
          timeout: 10000,
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          },
        });

        if (response.data?.data?.Catalog?.searchStore?.elements) {
          elements = response.data.data.Catalog.searchStore.elements;
          break;
        }
      } catch (err: unknown) {
        log.warn(
          `[EpicFreeGamesService] Falha ao consultar endpoint ${url}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    const games: EpicFreeGame[] = [];
    for (const el of elements) {
      const mapped = this.mapElementToEpicFreeGame(el);
      if (mapped) {
        games.push(mapped);
      }
    }

    games.sort((a, b) => {
      if (a.isFreeNow && !b.isFreeNow) return -1;
      if (!a.isFreeNow && b.isFreeNow) return 1;
      return a.title.localeCompare(b.title);
    });

    this.cache = { data: games, timestamp: now };
    return games;
  }

  public buildExchangeSsoUrl(pageUrl: string, exchangeCode: string): string {
    const code = exchangeCode.trim();
    if (!code) return pageUrl;
    const exchangeUrl = new URL("https://www.epicgames.com/id/exchange");
    exchangeUrl.searchParams.set("exchangeCode", code);
    exchangeUrl.searchParams.set("redirectUrl", pageUrl);
    return exchangeUrl.toString();
  }

  public isEpicLoginNavigation(rawUrl: string): boolean {
    try {
      const parsed = new URL(rawUrl);
      return (
        (parsed.hostname === "www.epicgames.com" ||
          parsed.hostname === "epicgames.com") &&
        (parsed.pathname === "/id/login" ||
          parsed.pathname.startsWith("/id/login/"))
      );
    } catch {
      return false;
    }
  }

  private async resolveInitialClaimUrl(pageUrl: string): Promise<string> {
    try {
      const { EpicStoreService } = await import(
        "@main/services/stores/epic-store-service"
      );
      if (!EpicStoreService.getAccount().connected) return pageUrl;

      const exchangeCode = await EpicStoreService.generateExchangeCode();
      if (!exchangeCode) return pageUrl;

      return this.buildExchangeSsoUrl(pageUrl, exchangeCode);
    } catch {
      return pageUrl;
    }
  }

  public async openClaimWindow(
    pageUrl: string,
    _gameTitle: string
  ): Promise<void> {
    const targetUrl = await this.resolveInitialClaimUrl(pageUrl);
    const { BrowserTabManager } = await import(
      "@main/services/browser/browser-tab-manager"
    );

    const tabId = await BrowserTabManager.openTab(targetUrl, {
      partition: "persist:epic_store",
      onClose: () => {
        import("@main/services/stores/epic-store-service")
          .then(({ EpicStoreService }) => EpicStoreService.syncLibrary())
          .catch(() => {});
        import("@main/services")
          .then(({ WindowManager }) => {
            WindowManager.sendToAppWindows("on-store-accounts-updated");
          })
          .catch(() => {});
      },
    });

    if (tabId) {
      BrowserTabManager.activateTab(tabId);
    }
  }
}

export const EpicFreeGamesService = new EpicFreeGamesServiceImpl();
