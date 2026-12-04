import type { GameShop, ShopDetailsWithAssets, ArtworkAssetType, ArtworkKind, ArtworkPage, GameArtworkSelection, GameArtworkOptions } from "@types";

export interface CatalogueArtworkElectronApi {
  getGameShopDetails: (
      objectId: string,
      shop: GameShop,
      language: string,
      options?: GameArtworkOptions
    ) => Promise<ShopDetailsWithAssets | null>;
  getCatalogueNames: (list: "developers" | "publishers") => Promise<string[]>;
  getGameArtwork: (
      shop: GameShop,
      objectId: string,
      kind: ArtworkKind,
      page?: number
    ) => Promise<ArtworkPage | null>;
  getGameArtworkSelection: (
      shop: GameShop,
      objectId: string
    ) => Promise<GameArtworkSelection | null>;
  setGameArtworkSelection: (params: {
      shop: GameShop;
      objectId: string;
      type: ArtworkAssetType;
      url?: string;
      artworkId?: number;
      clear?: boolean;
    }) => Promise<GameArtworkSelection | null>;
  getSkidrowRepacksForGame: (
      title: string,
      objectId?: string,
      shop?: string
    ) => Promise<import("@types").GameRepack[]>;
  getAnkerGamesRepacksForGame: (
      title: string
    ) => Promise<import("@types").GameRepack[]>;
  getLocalJsonRepacksForGame: (
      title: string
    ) => Promise<import("@types").GameRepack[]>;
  getPcPortCatalogue: () => Promise<{
      hasActiveSource: boolean;
      items: import("@types").PcPortCatalogueItem[];
    }>;
  syncPcPortCatalogue: () => Promise<{
      hasActiveSource: boolean;
      items: import("@types").PcPortCatalogueItem[];
    }>;
  getPcPortRepacksForGame: (
      title: string,
      objectId?: string
    ) => Promise<import("@types").GameRepack[]>;
  searchLocalCatalogueSources: (params: {
      fingerprints: string[];
      title?: string;
      page: number;
      pageSize: number;
    }) => Promise<{
      edges: import("@types").CatalogueSearchResult[];
      count: number;
    }>;
  getMetacriticScore: (
      gameTitle: string,
      releaseDate?: string | null
    ) => Promise<import("@types").SteamMetacritic | null>;
}
