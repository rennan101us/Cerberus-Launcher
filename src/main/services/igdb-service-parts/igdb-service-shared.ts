import crypto from "node:crypto";
import type { IgdbSimilarGameSummary, SteamGenre, SteamMovie, SteamScreenshot } from "@types";

export const IGDB_PLATFORM_IDS = {
  PC: 6,
  MAC: 14,
  SWITCH_1: 130,
  SWITCH_2: 508,
} as const;

export const ENCRYPTED_IGDB_CLIENT_ID =
  "a1b2c3d4e5f60718293a4b5c:f8088c8ee2040f0fa49476dede1e6a8e:34e21a0df395750f7d6ca89ab97ae4889d73b670875fbd5bc87c910dfa4d";

export const ENCRYPTED_IGDB_CLIENT_SECRET =
  "f1e2d3c4b5a69788695a4b3c:53efbf5ea829360dd78ddc122b10219e:369382741805bca0865bb34fa910ab63beb7ac5ce9bd98e3a0a2fc87a2ad";

export function decryptIgdbVaultValue(payload: string): string {
  try {
    const [ivHex, authTagHex, encryptedHex] = payload.split(":");
    if (!ivHex || !authTagHex || !encryptedHex) return "";
    const key = crypto.scryptSync(
      "cerberus-igdb-vault-v1",
      "cerberus-salt-2026",
      32
    );
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedHex, "hex")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return "";
  }
}

export const IGDB_TOKEN_KEY = "igdb:oauth:token";

export const IGDB_GAME_CACHE_PREFIX = "igdb:game:v1:";

export const GAME_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const NEGATIVE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export interface CachedOAuthToken {
  accessToken: string;
  expiresAt: number;
  clientId: string;
}

export interface RawIgdbGame {
  id: number;
  name: string;
  summary?: string;
  storyline?: string;
  first_release_date?: number;
  aggregated_rating?: number;
  rating?: number;
  platforms?: number[];
  cover?: { id: number; image_id: string };
  artworks?: Array<{
    id: number;
    image_id: string;
    width?: number;
    height?: number;
  }>;
  screenshots?: Array<{
    id: number;
    image_id: string;
    width?: number;
    height?: number;
  }>;
  videos?: Array<{ id: number; name?: string; video_id: string }>;
  genres?: Array<{ id: number; name: string }>;
  involved_companies?: Array<{
    developer?: boolean;
    publisher?: boolean;
    company?: { id: number; name: string };
  }>;
  language_supports?: Array<{
    language?: { name: string };
    language_support_type?: { name: string };
  }>;
  similar_games?: Array<{
    id: number;
    name: string;
    cover?: { image_id: string };
    platforms?: number[];
  }>;
}

export interface IgdbEnrichedGameDetails {
  igdbId: number;
  name: string;
  summary: string;
  storyline: string;
  aboutHtml: string;
  releaseDate: string;
  developers: string[];
  publishers: string[];
  genres: SteamGenre[];
  coverUrl: string | null;
  heroUrl: string | null;
  screenshots: SteamScreenshot[];
  movies: SteamMovie[];
  supportedLanguages: string;
  rating: number | null;
  similarGames: IgdbSimilarGameSummary[];
}

export interface CachedIgdbEntry {
  cachedAt: number;
  data: IgdbEnrichedGameDetails | null;
}

export function igdbImageUrl(
  imageId: string | undefined | null,
  size: "t_cover_big_2x" | "t_1080p" | "t_screenshot_big" | "t_720p"
): string | null {
  if (!imageId) return null;
  return `https://images.igdb.com/igdb/image/upload/${size}/${imageId}.jpg`;
}

export function normalizeTitle(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[™®©]/g, "")
    .replace(
      /\b(nintendo switch 2 edition|switch 2 edition|definitive edition|deluxe edition|complete edition|mac|macos|arm64|universal)\b/gi,
      " "
    )
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function titleSimilarityScore(query: string, candidate: string): number {
  const qNorm = normalizeTitle(query);
  const cNorm = normalizeTitle(candidate);
  if (!qNorm || !cNorm) return 0;
  if (qNorm === cNorm) return 100;
  if (cNorm.startsWith(qNorm) || qNorm.startsWith(cNorm)) {
    const ratio =
      Math.min(qNorm.length, cNorm.length) /
      Math.max(qNorm.length, cNorm.length);
    return Math.round(70 + ratio * 25);
  }
  const qWords = new Set(qNorm.split(/\s+/).filter(Boolean));
  const cWords = new Set(cNorm.split(/\s+/).filter(Boolean));
  let overlap = 0;
  for (const w of qWords) {
    if (cWords.has(w)) overlap++;
  }
  if (overlap === 0) return 0;
  const jaccard = overlap / new Set([...qWords, ...cWords]).size;
  const recall = overlap / qWords.size;
  return Math.round((jaccard * 0.55 + recall * 0.45) * 90);
}

export function formatReleaseDate(unixSec?: number): string {
  if (!unixSec || !Number.isFinite(unixSec)) return "";
  try {
    const d = new Date(unixSec * 1000);
    return d.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatSupportedLanguages(
  supports?: RawIgdbGame["language_supports"]
): string {
  if (!Array.isArray(supports) || supports.length === 0) return "";

  const langMap = new Map<string, { audio: boolean; text: boolean }>();
  for (const item of supports) {
    const langName = item.language?.name?.trim();
    if (!langName) continue;
    const typeName = (item.language_support_type?.name || "").toLowerCase();
    const cur = langMap.get(langName) || { audio: false, text: false };
    if (typeName.includes("audio")) cur.audio = true;
    else cur.text = true;
    langMap.set(langName, cur);
  }

  if (langMap.size === 0) return "";

  const parts: string[] = [];
  let hasAudio = false;
  for (const [name, flags] of langMap.entries()) {
    if (flags.audio) {
      hasAudio = true;
      parts.push(`${name}<strong>*</strong>`);
    } else {
      parts.push(name);
    }
  }
  return hasAudio
    ? `${parts.join(", ")}<br><strong>*</strong>idiomas com suporte completo de áudio`
    : parts.join(", ");
}

export function pickBestHeroUrl(raw: RawIgdbGame): string | null {
  const artworks = raw.artworks ?? [];
  const landscapeArt = artworks.find(
    (a) => (a.width ?? 0) > (a.height ?? 0) && a.image_id
  );
  if (landscapeArt) return igdbImageUrl(landscapeArt.image_id, "t_1080p");

  const screenshots = raw.screenshots ?? [];
  const landscapeShot = screenshots.find(
    (s) => (s.width ?? 0) >= (s.height ?? 0) && s.image_id
  );
  if (landscapeShot) return igdbImageUrl(landscapeShot.image_id, "t_1080p");

  if (artworks[0]?.image_id) {
    return igdbImageUrl(artworks[0].image_id, "t_1080p");
  }
  if (screenshots[0]?.image_id) {
    return igdbImageUrl(screenshots[0].image_id, "t_1080p");
  }
  return igdbImageUrl(raw.cover?.image_id, "t_1080p");
}

export function mapRawIgdbGame(raw: RawIgdbGame): IgdbEnrichedGameDetails {
  const developers = Array.from(
    new Set(
      (raw.involved_companies ?? [])
        .filter((ic) => ic.developer && ic.company?.name)
        .map((ic) => ic.company!.name)
    )
  );
  const publishers = Array.from(
    new Set(
      (raw.involved_companies ?? [])
        .filter((ic) => ic.publisher && ic.company?.name)
        .map((ic) => ic.company!.name)
    )
  );

  const genres: SteamGenre[] = (raw.genres ?? []).map((g) => ({
    id: String(g.id),
    name: g.name,
  }));

  const screenshots: SteamScreenshot[] = (raw.screenshots ?? [])
    .filter((s) => Boolean(s.image_id))
    .slice(0, 14)
    .map((s) => ({
      id: s.id,
      path_thumbnail: igdbImageUrl(s.image_id, "t_screenshot_big")!,
      path_full: igdbImageUrl(s.image_id, "t_1080p")!,
    }));

  const movies: SteamMovie[] = (raw.videos ?? [])
    .filter((v) => Boolean(v.video_id))
    .slice(0, 6)
    .map((v, idx) => ({
      id: v.id || idx + 1,
      youtube_id: v.video_id,
      thumbnail: `https://i.ytimg.com/vi/${v.video_id}/hqdefault.jpg`,
      name: v.name || `Trailer ${idx + 1}`,
      highlight: idx === 0,
    }));

  const summary = (raw.summary ?? "").trim();
  const storyline = (raw.storyline ?? "").trim();
  const paragraphs: string[] = [];
  if (summary) {
    paragraphs.push(`<p>${escapeHtml(summary).replace(/\n/g, "<br/>")}</p>`);
  }
  if (storyline && storyline !== summary) {
    paragraphs.push(
      `<h3>História</h3><p>${escapeHtml(storyline).replace(/\n/g, "<br/>")}</p>`
    );
  }

  const similarGames: IgdbSimilarGameSummary[] = (raw.similar_games ?? [])
    .filter((g) => Boolean(g.name))
    .slice(0, 12)
    .map((g) => ({
      id: g.id,
      name: g.name,
      coverUrl: igdbImageUrl(g.cover?.image_id, "t_cover_big_2x"),
    }));

  const ratingVal =
    typeof raw.aggregated_rating === "number"
      ? Math.round(raw.aggregated_rating)
      : typeof raw.rating === "number"
        ? Math.round(raw.rating)
        : null;

  return {
    igdbId: raw.id,
    name: raw.name,
    summary,
    storyline,
    aboutHtml: paragraphs.join(""),
    releaseDate: formatReleaseDate(raw.first_release_date),
    developers,
    publishers,
    genres,
    coverUrl: igdbImageUrl(raw.cover?.image_id, "t_cover_big_2x"),
    heroUrl: pickBestHeroUrl(raw),
    screenshots,
    movies,
    supportedLanguages: formatSupportedLanguages(raw.language_supports),
    rating: ratingVal,
    similarGames,
  };
}
