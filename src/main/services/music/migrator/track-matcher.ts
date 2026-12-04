import type { MusicTrack } from "../../../../types/ipc/music.ipc.types";
import type { ParsedSourceTrack } from "./source-parsers";

const BENIGN_PAREN_RE =
  /\s*[\(\[](?:feat\.?|ft\.?|featuring|with|remaster(?:ed)?|deluxe|radio edit|album version|explicit|clean|mono|stereo|bonus track|official(?:\s+(?:music\s+)?(?:video|audio|lyric(?:s)?))?|\d{4}\s+remaster(?:ed)?)[^\)\]]*[\)\]]/giu;
const BENIGN_DASH_RE =
  /\s+-\s+(?:remaster(?:ed)?(?:\s+\d{4})?|radio edit|album version|single version|deluxe|explicit|mono|stereo|\d{4}\s+remaster(?:ed)?).*$/iu;

export function stripBenignTitleTags(value: string): string {
  return value
    .replace(BENIGN_PAREN_RE, " ")
    .replace(BENIGN_DASH_RE, " ")
    .replace(/\b(?:feat\.?|ft\.?|featuring)\s+[^-\(\[]+$/iu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeUnicode(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(official|video|audio|lyrics|lyric|hd|4k|topic|vevo)\b/giu, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function extractPrimaryArtist(artist: string): string {
  const cleaned = artist.replace(/\s*-\s*topic$/i, "").replace(/vevo$/i, "").trim();
  const first = cleaned.split(/\s*(?:,|&|;|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\bx\b)\s*/i)[0];
  return (first || cleaned).trim();
}

function tokenSet(value: string): Set<string> {
  return new Set(normalizeUnicode(value).split(" ").filter(Boolean));
}

function overlapScore(a: string, b: string): number {
  const left = tokenSet(a);
  const right = tokenSet(b);
  if (!left.size || !right.size) return 0;
  let common = 0;
  for (const word of left) {
    if (right.has(word)) common++;
  }
  const jaccardLike = common / Math.max(left.size, right.size);
  const containment = common / Math.min(left.size, right.size);
  return Math.max(jaccardLike, containment * 0.92);
}

const VERSIONS = [
  "live",
  "remix",
  "acoustic",
  "instrumental",
  "cover",
  "karaoke",
  "sped up",
  "slowed",
];

function versions(title: string): string {
  const cleaned = normalizeUnicode(title);
  return VERSIONS.filter((version) =>
    new RegExp(`(^|\\s)${version}(\\s|$)`, "u").test(cleaned)
  ).join("|");
}

function durationAdjustment(sourceSec?: number, candSec?: number): number {
  if (!sourceSec || !candSec) return 0;
  const diff = Math.abs(sourceSec - candSec);
  if (diff <= 3) return 0.14;
  if (diff <= 8) return 0.08;
  if (diff <= 20) return 0;
  if (diff <= 35) return -0.12;
  return -0.35;
}

export function matchSourceTrack(
  source: ParsedSourceTrack,
  candidates: MusicTrack[]
): {
  track?: MusicTrack;
  reason?: string;
  topCandidates?: MusicTrack[];
} {
  const srcCleanTitle = stripBenignTitleTags(source.title);
  const srcPrimaryArtist = extractPrimaryArtist(source.artist);
  const srcPrimaryNorm = normalizeUnicode(srcPrimaryArtist);
  const srcVersions = versions(source.title);

  const ranked = candidates
    .map((track) => {
      if (srcVersions !== versions(track.title)) {
        return { track, score: 0 };
      }

      const candCleanTitle = stripBenignTitleTags(track.title);
      const titleScore = Math.max(
        overlapScore(srcCleanTitle, candCleanTitle),
        overlapScore(source.title, track.title),
        overlapScore(`${srcPrimaryArtist} ${srcCleanTitle}`, candCleanTitle)
      );

      const candPrimaryArtist = extractPrimaryArtist(track.artist);
      const candTitleNorm = normalizeUnicode(track.title);
      const artistScore = !srcPrimaryNorm
        ? 0.8
        : Math.max(
            overlapScore(source.artist, track.artist),
            overlapScore(srcPrimaryArtist, candPrimaryArtist),
            overlapScore(srcPrimaryArtist, track.artist),
            srcPrimaryNorm.length >= 2 && candTitleNorm.includes(srcPrimaryNorm)
              ? 0.95
              : 0
          );

      if (titleScore < 0.55 || artistScore < 0.5) {
        return { track, score: 0 };
      }

      const exactArtistBonus =
        srcPrimaryNorm &&
        normalizeUnicode(candPrimaryArtist) === srcPrimaryNorm
          ? 0.06
          : 0;
      const durAdj = durationAdjustment(source.durationSec, track.durationSec);
      const rawScore =
        titleScore * 0.62 + artistScore * 0.38 + exactArtistBonus + durAdj;

      return { track, score: Math.max(0, Math.min(1.2, rawScore)) };
    })
    .sort((a, b) => b.score - a.score);

  const topCandidates = ranked
    .filter((r) => r.score > 0)
    .slice(0, 3)
    .map((r) => r.track);

  if (!ranked[0] || ranked[0].score < 0.68) {
    return {
      reason:
        "Nenhuma gravação com título, artista e versão compatíveis foi encontrada.",
      topCandidates,
    };
  }

  return { track: ranked[0].track, topCandidates };
}
