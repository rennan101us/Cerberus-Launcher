import { session } from "electron";
import type {
  MusicTrack,
  MusicArtist,
  MusicAlbum,
  MusicPlaylist,
  MusicUserLibrary,
} from "../../../types/ipc/music.ipc.types";
import { musicStore } from "./music-store";
import { MUSIC_PARTITION, ytMusicEngine } from "./ytmusic-engine";
const YT_UA = "Mozilla/5.0";
function cleanJsonString(str: string): string {
  return str
    .replace(/\\u0026/g, "&")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, "\\")
    .trim();
}

async function fetchAuthenticatedYtMusicFeed(): Promise<{
  tracks: MusicTrack[];
  artists: MusicArtist[];
  albums: MusicAlbum[];
  playlists: MusicPlaylist[];
}> {
  const empty = { tracks: [], artists: [], albums: [], playlists: [] };
  try {
    const ses = session.fromPartition(MUSIC_PARTITION);
    const res = await ses.fetch("https://music.youtube.com/library/songs", {
      headers: { "User-Agent": YT_UA },
    });
    if (!res.ok) return empty;
    const html = await res.text();
    const tracks: MusicTrack[] = [];
    const artists: MusicArtist[] = [];
    const albums: MusicAlbum[] = [];
    const seenVid = new Set<string>();
    const seenArt = new Set<string>();

    const vidRegex =
      /"videoId":"([a-zA-Z0-9_-]{11})".*?"title":\{"runs":\[\{"text":"([^"]+)"\}/g;
    let m: RegExpExecArray | null;
    while ((m = vidRegex.exec(html)) !== null && tracks.length < 30) {
      const [, id, rawTitle] = m;
      if (seenVid.has(id)) continue;
      seenVid.add(id);
      tracks.push({
        id,
        title: cleanJsonString(rawTitle),
        artist: "YouTube Music",
        durationSec: 0,
        artworkUrl: `https://i.ytimg.com/vi/${id}/sddefault.jpg`,
        source: "ytmusic",
      });
    }

    const artRes = await ses.fetch(
      "https://music.youtube.com/library/artists",
      {
        headers: { "User-Agent": YT_UA },
      }
    );
    if (artRes.ok) {
      const artHtml = await artRes.text();
      const artRegex =
        /"browseId":"(UC[a-zA-Z0-9_-]{20,})".*?"text":"([^"]{2,60})"/g;
      while ((m = artRegex.exec(artHtml)) !== null && artists.length < 24) {
        const [, id, rawName] = m;
        const name = cleanJsonString(rawName);
        if (seenArt.has(name.toLowerCase())) continue;
        seenArt.add(name.toLowerCase());
        artists.push({
          id,
          name,
          artworkUrl: "",
        });
      }
    }

    return { tracks, artists, albums, playlists: [] };
  } catch {
    return empty;
  }
}

export async function getUnifiedUserLibrary(): Promise<MusicUserLibrary> {
  const [local, hiddenIds, isSignedIn] = await Promise.all([
    musicStore.getUserLibrary(),
    musicStore.getHiddenYtIds(),
    ytMusicEngine.checkPersistedAuth(),
  ]);

  const hidden = new Set(hiddenIds);
  if (!isSignedIn) {
    return local;
  }

  const yt = await fetchAuthenticatedYtMusicFeed();

  const mergedTracks = [...local.tracks];
  const trackIds = new Set(mergedTracks.map((t) => t.id));
  for (const t of yt.tracks) {
    if (!trackIds.has(t.id) && !hidden.has(t.id)) {
      trackIds.add(t.id);
      mergedTracks.push(t);
    }
  }

  const mergedArtists = [...local.artists];
  const artistNames = new Set(mergedArtists.map((a) => a.name.toLowerCase()));
  for (const a of yt.artists) {
    if (!artistNames.has(a.name.toLowerCase()) && !hidden.has(a.id)) {
      artistNames.add(a.name.toLowerCase());
      mergedArtists.push(a);
    }
  }

  const mergedAlbums = [...local.albums];
  const albumIds = new Set(mergedAlbums.map((a) => a.id));
  for (const a of yt.albums) {
    if (!albumIds.has(a.id) && !hidden.has(a.id)) {
      albumIds.add(a.id);
      mergedAlbums.push(a);
    }
  }

  return {
    tracks: mergedTracks,
    albums: mergedAlbums,
    artists: mergedArtists,
    playlists: local.playlists,
    recentlyPlayed: local.recentlyPlayed,
  };
}
