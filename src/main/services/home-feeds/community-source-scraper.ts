import { logger } from "@main/services/logger";
import { ExtensionRegistry } from "@main/services/extensions";
import { ExternalProviderService } from "@main/services/providers/external-provider-service";

export interface SkidrowCodexDownloadLink {
  label: string;
  url: string;
  type: "torrent" | "direct" | "debrid" | "mirror";
}

export interface SkidrowCodexGameResult {
  title: string;
  postUrl: string;
  links: SkidrowCodexDownloadLink[];
}

class SkidrowCodexScraperImpl {
  public async searchGames(
    query: string
  ): Promise<Array<{ title: string; postUrl: string }>> {
    const clean = query.trim();
    if (!clean) return [];

    try {
      const providerResults = await ExternalProviderService.searchFeed(clean);
      if (providerResults.length > 0) return providerResults;
      if (ExtensionRegistry.hasExtension("community-scraper")) {
        return await ExtensionRegistry.search("community-scraper", clean);
      }
      return [];
    } catch (err) {
      logger.error(
        `[SkidrowCodexScraper] Search failed for query "${query}" via extension`,
        err
      );
      return [];
    }
  }

  public async extractLinksFromPost(
    postUrl: string
  ): Promise<SkidrowCodexDownloadLink[]> {
    try {
      const providerLinks = await ExternalProviderService.extractLinks(postUrl);
      if (providerLinks.length > 0) return providerLinks;
      if (ExtensionRegistry.hasExtension("community-scraper")) {
        return await ExtensionRegistry.extractLinks(
          "community-scraper",
          postUrl
        );
      }
      return [];
    } catch (err) {
      logger.error(
        `[SkidrowCodexScraper] Failed to extract links from ${postUrl} via extension`,
        err
      );
      return [];
    }
  }
}

export const SkidrowCodexScraper = new SkidrowCodexScraperImpl();
