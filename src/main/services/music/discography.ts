import type {
  MusicAlbum,
  MusicArtistDetails,
  MusicTrack,
} from "../../../types/ipc/music.ipc.types";
import {
  catalogueRequest,
  collectCataloguePages,
  type CatalogueRequest,
} from "./catalogue-client.js";

interface Credit {
  name?: string;
  joinphrase?: string;
  artist?: { id: string; name: string };
}
interface Artist {
  id: string;
  name: string;
  score?: number;
  disambiguation?: string;
}
interface Recording {
  id: string;
  title: string;
  length?: number;
  disambiguation?: string;
  "artist-credit"?: Credit[];
}
interface ReleaseGroup {
  id: string;
  title: string;
  "first-release-date"?: string;
  "artist-credit"?: Credit[];
}
interface Release {
  id: string;
  title: string;
  status?: string;
  date?: string;
  country?: string;
  "artist-credit"?: Credit[];
  media?: Array<{
    "track-count"?: number;
    tracks?: Array<{
      id: string;
      title: string;
      length?: number;
      recording?: Recording;
      "artist-credit"?: Credit[];
    }>;
  }>;
}

const normalized = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const creditName = (credits?: Credit[], fallback = "") =>
  credits
    ?.map(
      (credit) =>
        `${credit.name ?? credit.artist?.name ?? ""}${credit.joinphrase ?? ""}`
    )
    .join("") || fallback;
const cover = (id: string) =>
  `https://coverartarchive.org/release-group/${id}/front-500`;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function recordingTitle(recording: Recording): string {
  const version = recording.disambiguation?.match(
    /\b(live|remix|acoustic|instrumental|cover|karaoke)\b/i
  )?.[0];
  return version && !new RegExp(`\\b${version}\\b`, "i").test(recording.title)
    ? `${recording.title} (${recording.disambiguation})`
    : recording.title;
}

export async function findCatalogueArtist(
  name: string,
  request = catalogueRequest
): Promise<Artist> {
  const query = `artist:"${name.replace(/["\\]/g, " ")}"`;
  const data = await request("artist", { query, limit: "25" });
  const artists = (data.artists ?? []) as Artist[];
  const exact = artists.filter(
    (artist) => normalized(artist.name) === normalized(name)
  );
  if (!exact.length)
    throw new Error(
      `Artista “${name}” não encontrado no catálogo. Revise o nome ou tente novamente.`
    );
  if (exact.length > 1)
    throw new Error(
      `Há mais de um artista chamado “${name}”. Abra um artista identificado no catálogo.`
    );
  return exact[0];
}

export async function getCatalogueArtist(
  name: string,
  artistId?: string,
  request: CatalogueRequest = catalogueRequest
): Promise<MusicArtistDetails> {
  const id = artistId?.replace(/^mb-artist:/, "");
  const artist =
    id && uuid.test(id)
      ? ((await request(`artist/${id}`)) as unknown as Artist)
      : await findCatalogueArtist(name, request);
  const [groups, recordings] = await Promise.all([
    collectCataloguePages<ReleaseGroup>(
      request,
      "release-group",
      {
        artist: artist.id,
        "release-group-status": "website-default",
        inc: "artist-credits",
      },
      "release-groups",
      "release-group-count"
    ),
    collectCataloguePages<Recording>(
      request,
      "recording",
      { artist: artist.id, inc: "artist-credits" },
      "recordings",
      "recording-count"
    ),
  ]);
  const albums: MusicAlbum[] = groups
    .map((group) => ({
      id: `mb-group:${group.id}`,
      title: group.title,
      artist: creditName(group["artist-credit"], artist.name),
      artworkUrl: cover(group.id),
      year: group["first-release-date"]?.slice(0, 4),
    }))
    .sort(
      (a, b) =>
        (b.year ?? "").localeCompare(a.year ?? "") ||
        a.title.localeCompare(b.title)
    );
  return {
    id: `mb-artist:${artist.id}`,
    name: artist.name,
    artworkUrl: albums[0]?.artworkUrl ?? "",
    bannerUrl: albums[0]?.artworkUrl ?? "",
    albums,
    topTracks: recordings
      .map<MusicTrack>((recording) => ({
        id: `mb-recording:${recording.id}`,
        title: recordingTitle(recording),
        artist: creditName(recording["artist-credit"], artist.name),
        durationSec: (recording.length ?? 0) / 1000,
        artworkUrl: albums[0]?.artworkUrl ?? "",
        source: "catalogue",
        artistId: `mb-artist:${artist.id}`,
      }))
      .sort((a, b) => a.title.localeCompare(b.title)),
    videos: [],
    liveShows: [],
    catalogueComplete: true,
    catalogueSource: "MusicBrainz",
  };
}

export async function getCatalogueAlbum(
  title: string,
  artist: string,
  albumId?: string,
  request: CatalogueRequest = catalogueRequest
): Promise<MusicAlbum> {
  let id = albumId?.replace(/^mb-group:/, "");
  if (!id || !uuid.test(id)) {
    const data = await request("release-group", {
      query: `releasegroup:"${title.replace(/["\\]/g, " ")}" AND artist:"${artist.replace(/["\\]/g, " ")}"`,
      limit: "25",
    });
    const groups = (data["release-groups"] ?? []) as ReleaseGroup[];
    const exact = groups.filter(
      (group) =>
        normalized(group.title) === normalized(title) &&
        normalized(creditName(group["artist-credit"])).includes(
          normalized(artist)
        )
    );
    if (exact.length !== 1)
      throw new Error(
        "Não foi possível identificar este álbum com segurança no catálogo."
      );
    id = exact[0].id;
  }
  const group = await request(`release-group/${id}`, {
    inc: "releases+artist-credits",
  });
  const releases = (group.releases ?? []) as Release[];
  const official = releases.filter(
    (release) => !release.status || release.status === "Official"
  );
  const selected = official.sort((a, b) =>
    (a.date ?? "9999").localeCompare(b.date ?? "9999")
  )[0];
  if (!selected)
    throw new Error("Este álbum não tem uma edição acessível no catálogo.");
  const release = (await request(`release/${selected.id}`, {
    inc: "recordings+artist-credits",
  })) as unknown as Release;
  const tracks: MusicTrack[] = [];
  for (const medium of release.media ?? []) {
    const rows = medium.tracks ?? [];
    if (medium["track-count"] !== rows.length)
      throw new Error(
        "A edição do álbum foi carregada parcialmente. Tente novamente."
      );
    for (const row of rows)
      tracks.push({
        id: `mb-recording:${row.recording?.id ?? row.id}`,
        title: row.title,
        artist: creditName(
          row["artist-credit"] ??
            row.recording?.["artist-credit"] ??
            release["artist-credit"],
          artist
        ),
        album: release.title,
        durationSec: (row.length ?? row.recording?.length ?? 0) / 1000,
        artworkUrl: cover(id),
        source: "catalogue",
        artistId: row["artist-credit"]?.[0]?.artist?.id
          ? `mb-artist:${row["artist-credit"]![0].artist!.id}`
          : undefined,
        albumId: `mb-group:${id}`,
      });
  }
  if (!tracks.length)
    throw new Error("O catálogo não retornou as faixas desta edição.");
  return {
    id: `mb-group:${id}`,
    title: release.title,
    artist: creditName(release["artist-credit"], artist),
    artworkUrl: cover(id),
    year: release.date?.slice(0, 4),
    tracks,
    catalogueComplete: true,
  };
}
