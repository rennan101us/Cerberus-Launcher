import { normalizeTitle } from "./crossover-compat-shared";

export class CrossOverCompatibilityServiceLayer1 {
  protected static syncInFlight = false;

  protected static getCacheKey(
    title: string,
    steamAppId?: string | null
  ): string {
    if (steamAppId) return `steam:${steamAppId}`;
    return `title:${normalizeTitle(title)}`;
  }
}
