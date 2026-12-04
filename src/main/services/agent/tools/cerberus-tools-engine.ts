import type { CerberusActionCard } from "@types";
import { WalkthroughSearchHelper } from "./walkthrough-search.js";
import { CerberusToolsEngineLayer1 } from "./cerberus-tools-engine-parts/cerberus-tools-engine-layer-1";
export * from "./cerberus-tools-engine-parts/cerberus-tools-engine-shared";

export class CerberusToolsEngine extends CerberusToolsEngineLayer1 {
  public static async searchWalkthroughWithContext(
    gameTitle: string,
    query: string
  ): Promise<{ cards: CerberusActionCard[]; guidesContext: string }> {
    const guides = await WalkthroughSearchHelper.searchGuides(gameTitle, query);
    const cards: CerberusActionCard[] = guides.map((g) => ({
      type: "walkthrough",
      title: g.title,
      data: {
        gameTitle,
        url: g.url,
        description: `Fonte: ${g.source} — ${g.snippet}`,
      },
    }));
    const guidesContext = WalkthroughSearchHelper.formatGuidesForPrompt(guides);
    return { cards, guidesContext };
  }

  public static async searchWalkthrough(gameTitle: string, query: string): Promise<CerberusActionCard[]> {
    const { cards } = await this.searchWalkthroughWithContext(gameTitle, query);
    return cards;
  }
}
