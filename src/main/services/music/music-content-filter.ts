import type {
  MusicArtistVideo,
  MusicTrack,
} from "../../../types/ipc/music.ipc.types";

const OFFICIAL_LABEL_KEYWORDS = [
  "vevo",
  "records",
  "recordings",
  "music",
  "entertainment",
  "sony",
  "universal",
  "warner",
  "atlantic",
  "interscope",
  "republic",
  "columbia",
  "rca",
  "epitaph",
  "fueled by ramen",
  "nuclear blast",
  "roadrunner",
  "sumerian",
  "hopeless",
  "fearless",
  "sharptone",
  "spinefarm",
  "century media",
  "napalm",
  "pure noise",
  "rise records",
  "unfd",
  "monstercat",
  "spinnin",
  "kondzilla",
  "gr6",
  "som livre",
  "deckdisc",
  "sub pop",
  "matador",
  "4ad",
  "domino",
  "ninja tune",
  "warp",
  "def jam",
  "capitol",
  "parlophone",
  "island",
  "polydor",
  "virgin",
  "bmg",
  "concord",
  "loma vista",
  "better noise",
  "earache",
  "metal blade",
  "season of mist",
  "aniplex",
  "lantis",
  "pony canyon",
  "avex",
  "toho",
  "bandai namco",
  "square enix",
  "capcom",
  "nintendo",
  "riot games",
];

const UNOFFICIAL_TITLE_PATTERNS = [
  /\b(cover|drum cover|guitar cover|bass cover|piano cover|vocal cover)\b/i,
  /\b(karaoke|instrumental cover|8d audio|nightcore|slowed|reverb|sped up)\b/i,
  /\b(reaction|reacts to|reagindo|review|unboxing|tier list|ranking)\b/i,
  /\b(tutorial|how to play|lesson|aula de|cifra|tablatura)\b/i,
  /\b(type beat|free beat|prod\.?\s*by)\b/i,
  /\b(fan\s*made|fan\s*video|amv|gmv|edit|tiktok|shorts)\b/i,
  /\b(podcast|mesacast|entrevista|interview|noticias|news|jornal|debate|politica)\b/i,
  /\b(gameplay|walkthrough|playthrough|detonado|trailer|teaser|vlog)\b/i,
];

const NON_MUSIC_RADIO_PATTERNS = [
  /\b(podcast|mesacast|entrevista|interview|talk show|debate|jornal|noticias|news)\b/i,
  /\b(gameplay|walkthrough|playthrough|detonado|speedrun|unboxing|review|vlog)\b/i,
  /\b(reaction|reacts|reagindo|tutorial|aula|curso|palestra|documentario|documentary)\b/i,
  /\b(politica|eleicao|eleicoes|governo|senado|congresso|futebol ao vivo|jogo completo)\b/i,
  /\b(full movie|filme completo|episodio completo|trailer oficial)\b/i,
];

function norm(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isUnofficialOrNonMusicTitle(title: string): boolean {
  return UNOFFICIAL_TITLE_PATTERNS.some((re) => re.test(title));
}

export function isOfficialMusicChannel(
  channelName: string,
  expectedArtist?: string
): boolean {
  const ch = norm(channelName);
  if (!ch || ch === "youtube music" || ch === "unknown") return false;

  // YouTube auto-generated Topic channels and VEVO channels are always official
  if (ch.endsWith(" topic") || ch.endsWith("- topic") || ch.includes("vevo")) {
    return true;
  }

  // Known record labels & official publishers
  if (OFFICIAL_LABEL_KEYWORDS.some((kw) => ch.includes(kw))) {
    return true;
  }

  // If we have an expected artist, the channel must match the artist closely
  if (expectedArtist) {
    const exp = norm(expectedArtist);
    if (!exp) return false;
    if (ch === exp || ch.startsWith(`${exp} `) || ch.includes(exp)) {
      return true;
    }
    const expTokens = exp.split(" ").filter((t) => t.length > 2);
    if (
      expTokens.length > 0 &&
      expTokens.every((token) => ch.includes(token))
    ) {
      return true;
    }
    return false;
  }

  // Reject obvious fan / reupload channel names
  if (
    /\b(lyrics|lyric|fan|covers|edits|mixes|compilation|channel|tv|clips|cortes|reupload|archive|daily|world|vibes|beats)\b/i.test(
      ch
    )
  ) {
    return false;
  }

  return true;
}

export function filterOfficialReleases(
  tracks: MusicTrack[],
  expectedArtist?: string,
  limit = 16
): MusicTrack[] {
  const seen = new Set<string>();
  const out: MusicTrack[] = [];

  for (const track of tracks) {
    if (!track.id || seen.has(track.id)) continue;
    if (isUnofficialOrNonMusicTitle(track.title)) continue;
    if (!isOfficialMusicChannel(track.artist, expectedArtist)) continue;
    // Skip super-long non-track compilations (> 18 min) in singles/releases
    if (track.durationSec > 1080) continue;
    seen.add(track.id);
    out.push({
      ...track,
      artist: track.artist.replace(/\s*-\s*Topic$/i, "").trim(),
    });
    if (out.length >= limit) break;
  }

  return out;
}

export function filterOfficialLiveVideos(
  videos: MusicArtistVideo[],
  expectedArtist?: string,
  limit = 12
): MusicArtistVideo[] {
  const seen = new Set<string>();
  const out: MusicArtistVideo[] = [];
  for (const v of videos) {
    if (!v.id || seen.has(v.id)) continue;
    if (/\b(reaction|reacts|review|cover|tutorial|vlog|unboxing)\b/i.test(v.title)) {
      continue;
    }
    const ch = norm(v.artist);
    const isFestivalOrLive =
      /\b(live|festival|rock in rio|lollapalooza|download|wacken|hellfest|kexp|tiny desk|npr|bbc radio|audiotree|vevo|mtv|session|concert)\b/i.test(
        `${ch} ${norm(v.title)}`
      );
    if (!isOfficialMusicChannel(v.artist, expectedArtist) && !isFestivalOrLive) {
      continue;
    }
    seen.add(v.id);
    out.push(v);
    if (out.length >= limit) break;
  }
  return out;
}

export function filterPureMusicTracks(
  tracks: MusicTrack[],
  limit = 16
): MusicTrack[] {
  const seen = new Set<string>();
  const out: MusicTrack[] = [];
  for (const track of tracks) {
    if (!track.id || seen.has(track.id)) continue;
    const hay = `${track.title} ${track.artist}`;
    if (NON_MUSIC_RADIO_PATTERNS.some((re) => re.test(hay))) continue;
    // Avoid 2-hour podcasts sneaking into music radio
    if (track.durationSec > 3600) continue;
    seen.add(track.id);
    out.push({
      ...track,
      artist: track.artist.replace(/\s*-\s*Topic$/i, "").trim(),
    });
    if (out.length >= limit) break;
  }
  return out;
}

const ARTIST_TRACK_REJECT_RE =
  /\b(remix|rework|bootleg|mashup|vip\s*mix|club\s*mix|extended\s*mix|dub\s*mix|karaoke|tribute|cover|slowed|reverb|nightcore|sped\s*up|commentary|demo\s*version|radio\s*edit)\b/i;

function canonicalSongKey(title: string): string {
  return norm(
    title
      .replace(
        /\s*[\(\[](?:deluxe|remaster(?:ed)?(?:\s*\d{4})?|single\s*version|album\s*version|bonus\s*track|explicit|clean|original\s*mix|mono|stereo|anniversary|special\s*edition|expanded|live(?:\s+at|\s+in|\s+from)?[^\)\]]*)[\)\]]/gi,
        ""
      )
      .replace(/\s*-\s*(?:remaster(?:ed)?(?:\s*\d{4})?|single\s*version|radio\s*edit|bonus\s*track|live\b.*|deluxe\b.*)$/i, "")
  );
}

export function cleanAndDeduplicateArtistTracks(
  tracks: MusicTrack[],
  artistName: string
): MusicTrack[] {
  const targetArtist = norm(artistName);
  const targetTokens = targetArtist.split(" ").filter((t) => t.length > 2);
  const seenTitles = new Map<string, MusicTrack>();

  for (const track of tracks) {
    const title = (track.title || "").trim();
    if (!title) continue;
    if (ARTIST_TRACK_REJECT_RE.test(title)) continue;

    // Ensure the track actually belongs to this artist (reject covers/compilations by others)
    const trackArtist = norm(track.artist || "");
    if (targetArtist && trackArtist) {
      const artistMatches =
        trackArtist === targetArtist ||
        trackArtist.includes(targetArtist) ||
        targetArtist.includes(trackArtist) ||
        (targetTokens.length > 0 &&
          targetTokens.every((tok) => trackArtist.includes(tok)));
      if (!artistMatches) continue;
    }

    const key = canonicalSongKey(title);
    if (!key) continue;

    const existing = seenTitles.get(key);
    if (!existing) {
      seenTitles.set(key, track);
    } else {
      // Prefer studio version over live/remaster variants
      const existingIsVariant = /\b(live|acoustic|remaster|deluxe|edit)\b/i.test(
        existing.title
      );
      const currentIsVariant = /\b(live|acoustic|remaster|deluxe|edit)\b/i.test(
        title
      );
      if (existingIsVariant && !currentIsVariant) {
        seenTitles.set(key, {
          ...track,
          isNew: Boolean(existing.isNew || track.isNew),
          releaseDate: existing.releaseDate || track.releaseDate,
        });
      } else if (track.isNew && !existing.isNew) {
        seenTitles.set(key, {
          ...existing,
          isNew: true,
          releaseDate: track.releaseDate || existing.releaseDate,
        });
      }
    }
  }

  return Array.from(seenTitles.values());
}
