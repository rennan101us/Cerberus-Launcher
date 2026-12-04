import { scoreSwitchTitleMatch } from "../nx-core-parsers";
import { NxArtworkServiceLayer3 } from "./nx-artwork-layer-3";

export class NxArtworkServiceLayer4 extends NxArtworkServiceLayer3 {
  protected static async queryNintendoEuropeArtwork(
    title: string
  ): Promise<{ coverUrl: string | null; heroUrl: string | null }> {
    const clean = title
      .replace(/™|®|©/g, "")
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\([^)]*\)/g, " ")
      .trim();
    if (clean.length < 2) return { coverUrl: null, heroUrl: null };
    try {
      const url = `https://searching.nintendo-europe.com/en/select?q=${encodeURIComponent(clean)}&fq=type:GAME&rows=8&wt=json`;
      const res = await fetch(url, {
        headers: { "User-Agent": "CerberusLauncher/1.0" },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) return { coverUrl: null, heroUrl: null };
      const data = (await res.json()) as {
        response?: {
          docs?: Array<{
            title?: string;
            image_url_sq_s?: string;
            image_url?: string;
            image_url_h2x1_s?: string;
          }>;
        };
      };
      const docs = data?.response?.docs ?? [];
      let bestDoc: (typeof docs)[number] | null = null;
      let bestScore = 0;
      for (const doc of docs) {
        if (!doc.title) continue;
        const score = scoreSwitchTitleMatch(clean, doc.title);
        if (score >= 0.65 && score > bestScore) {
          bestScore = score;
          bestDoc = doc;
        }
      }
      if (!bestDoc) return { coverUrl: null, heroUrl: null };
      const normalizeHttps = (raw?: string): string | null => {
        if (!raw) return null;
        return raw.startsWith("//") ? `https:${raw}` : raw;
      };
      return {
        coverUrl:
          normalizeHttps(bestDoc.image_url_sq_s) ??
          normalizeHttps(bestDoc.image_url),
        heroUrl:
          normalizeHttps(bestDoc.image_url_h2x1_s) ??
          normalizeHttps(bestDoc.image_url),
      };
    } catch {
      return { coverUrl: null, heroUrl: null };
    }
  }

  protected static async querySteamStoreArtwork(
    title: string
  ): Promise<{ coverUrl: string | null; heroUrl: string | null }> {
    const clean = title
      .replace(/™|®|©/g, "")
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\([^)]*\)/g, " ")
      .trim();
    if (clean.length < 2) return { coverUrl: null, heroUrl: null };
    try {
      const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(clean)}&l=english&cc=US`;
      const res = await fetch(url, {
        headers: { "User-Agent": "CerberusLauncher/1.0" },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) return { coverUrl: null, heroUrl: null };
      const data = (await res.json()) as {
        items?: Array<{ id?: number; name?: string; tiny_image?: string }>;
      };
      const items = data?.items ?? [];
      let bestId: number | null = null;
      let bestScore = 0;
      for (const item of items) {
        if (!item.name || !item.id) continue;
        const score = scoreSwitchTitleMatch(clean, item.name);
        if (score >= 0.72 && score > bestScore) {
          bestScore = score;
          bestId = item.id;
        }
      }
      if (!bestId) return { coverUrl: null, heroUrl: null };
      return {
        coverUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${bestId}/library_600x900.jpg`,
        heroUrl: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${bestId}/library_hero.jpg`,
      };
    } catch {
      return { coverUrl: null, heroUrl: null };
    }
  }
}
