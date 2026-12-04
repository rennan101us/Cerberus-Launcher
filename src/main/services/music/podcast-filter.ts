import type { MusicTrack } from "../../../types/ipc/music.ipc.types";

const POLITICAL_PHRASES = [
  "politica",
  "politico",
  "eleicoes",
  "eleicao",
  "eleitoral",
  "presidente",
  "presidencia",
  "lula",
  "bolsonaro",
  "trump",
  "biden",
  "congresso",
  "senado",
  "senador",
  "deputado",
  "camara dos deputados",
  "partido",
  "partidario",
  "esquerda",
  "direita",
  "governo",
  "ministro",
  "prefeito",
  "governador",
  "campanha eleitoral",
  "petista",
  "bolsonarista",
  "impeachment",
  "democracia",
  "ditadura",
  "comunismo",
  "capitalismo",
  "geopolitica",
];

const POLITICAL_ACRONYM_RE = /\b(pl|pt|psol|stf|psdb|mdb|pdt|pcdob)\b/i;

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function isPoliticalPodcast(title: string, artist: string): boolean {
  const hay = normalizeText(`${title} ${artist}`);
  if (POLITICAL_ACRONYM_RE.test(hay)) return true;
  return POLITICAL_PHRASES.some((term) => hay.includes(term));
}

export function filterAndDedupePodcasts(
  tracks: MusicTrack[],
  blockPolitical: boolean,
  limit: number
): MusicTrack[] {
  const seen = new Set<string>();
  const out: MusicTrack[] = [];
  for (const track of tracks) {
    if (!track.id || seen.has(track.id)) continue;
    if (blockPolitical && isPoliticalPodcast(track.title, track.artist)) {
      continue;
    }
    seen.add(track.id);
    out.push(track);
    if (out.length >= limit) break;
  }
  return out;
}
