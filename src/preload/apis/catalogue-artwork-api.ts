import { ipcRenderer } from "electron";
import type { GameShop, ArtworkAssetType, ArtworkKind, ArtworkPage, GameArtworkSelection, GameArtworkOptions } from "@types";

export const catalogueArtworkApi = {
  getGameShopDetails: (
    objectId: string,
    shop: GameShop,
    language: string,
    options?: GameArtworkOptions
  ) =>
    ipcRenderer.invoke("getGameShopDetails", objectId, shop, language, options),
  getCatalogueNames: (list: "developers" | "publishers") =>
    ipcRenderer.invoke("getCatalogueNames", list),
  getGameArtwork: (
    shop: GameShop,
    objectId: string,
    kind: ArtworkKind,
    page?: number
  ): Promise<ArtworkPage | null> =>
    ipcRenderer.invoke("getGameArtwork", shop, objectId, kind, page),
  getGameArtworkSelection: (
    shop: GameShop,
    objectId: string
  ): Promise<GameArtworkSelection | null> =>
    ipcRenderer.invoke("getGameArtworkSelection", shop, objectId),
  setGameArtworkSelection: (params: {
    shop: GameShop;
    objectId: string;
    type: ArtworkAssetType;
    url?: string;
    artworkId?: number;
    clear?: boolean;
  }): Promise<GameArtworkSelection | null> =>
    ipcRenderer.invoke("setGameArtworkSelection", params),
  getSkidrowRepacksForGame: (
    title: string,
    objectId?: string,
    shop?: string
  ) =>
    ipcRenderer.invoke(
      "getSkidrowRepacksForGame",
      title,
      objectId,
      shop
    ) as Promise<import("@types").GameRepack[]>,
  getAnkerGamesRepacksForGame: (title: string) =>
    ipcRenderer.invoke("getAnkerGamesRepacksForGame", title) as Promise<
      import("@types").GameRepack[]
    >,
  getLocalJsonRepacksForGame: (title: string) =>
    ipcRenderer.invoke("getLocalJsonRepacksForGame", title) as Promise<
      import("@types").GameRepack[]
    >,
  getPcPortCatalogue: () =>
    ipcRenderer.invoke("getPcPortCatalogue") as Promise<{
      hasActiveSource: boolean;
      items: import("@types").PcPortCatalogueItem[];
    }>,
  syncPcPortCatalogue: () =>
    ipcRenderer.invoke("syncPcPortCatalogue") as Promise<{
      hasActiveSource: boolean;
      items: import("@types").PcPortCatalogueItem[];
    }>,
  getPcPortRepacksForGame: (title: string, objectId?: string) =>
    ipcRenderer.invoke("getPcPortRepacksForGame", title, objectId) as Promise<
      import("@types").GameRepack[]
    >,
  searchLocalCatalogueSources: (params: {
    fingerprints: string[];
    title?: string;
    page: number;
    pageSize: number;
  }) =>
    ipcRenderer.invoke("searchLocalCatalogueSources", params) as Promise<{
      edges: import("@types").CatalogueSearchResult[];
      count: number;
    }>,
  getMetacriticScore: (gameTitle: string, releaseDate?: string | null) =>
    ipcRenderer.invoke(
      "getMetacriticScore",
      gameTitle,
      releaseDate
    ) as Promise<import("@types").SteamMetacritic | null>,
};
