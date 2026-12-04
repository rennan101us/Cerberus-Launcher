export interface MsStoreLocalizedProperties {
  ProductTitle?: string;
  ProductDescription?: string;
  ShortDescription?: string;
  PublisherName?: string;
  DeveloperName?: string;
  Images?: Array<{
    Uri?: string;
    ImagePurpose?: string;
  }>;
  Videos?: Array<{
    Uri?: string;
    VideoPurpose?: string;
    PreviewImagePolicy?: { Uri?: string };
  }>;
}

export interface MsStoreProduct {
  ProductId?: string;
  LocalizedProperties?: MsStoreLocalizedProperties[];
}

export const formatMsUri = (uri?: string | null): string => {
  if (!uri) return "";
  if (uri.startsWith("http://") || uri.startsWith("https://")) return uri;
  if (uri.startsWith("//")) return `https:${uri}`;
  return `https://${uri}`;
};
