export const XBOX_CLOUD_SIGL_URL =
  "https://catalog.gamepass.com/sigls/v2?id=29a81209-df6f-41fd-a528-2ae6b91f719c&language=en-us&market=US";

export const XBOX_DISPLAY_CATALOG_URL =
  "https://displaycatalog.mp.microsoft.com/v7.0/products";

export const XBOX_PARTITION = "persist:xbox_cloud";

export interface SiglItem {
  id?: string;
}

export interface DisplayCatalogProduct {
  ProductId: string;
  LocalizedProperties?: Array<{
    ProductTitle?: string;
    ProductDescription?: string;
    PublisherName?: string;
    DeveloperName?: string;
    Images?: Array<{
      ImagePurpose: string;
      Uri: string;
    }>;
  }>;
}
