import { createHash } from "node:crypto";
import { BrowserWindow } from "electron";
import { v4 as uuidv4 } from "uuid";
import type { MusicMigrationProgress } from "../../../../types/ipc/music.ipc.types";
import { resolveMigration } from "./migration-runner";
import { searchYtMusicInnerTube } from "../ytmusic-innertube-search";
import { musicStore } from "../music-store";
import { ytMusicEngine } from "../ytmusic-engine";
import {
  parseCsvPlaylist,
  parseM3uPlaylist,
  parsePlaylistFromUrl,
  type ParsedSourcePlaylist,
} from "./source-parsers";

let pendingWrite: Promise<unknown> = Promise.resolve();
function serializeWrite<T>(write: () => Promise<T>): Promise<T> {
  const next = pendingWrite.catch(() => {}).then(write);
  pendingWrite = next;
  return next;
}

function broadcastMigration(progress: MusicMigrationProgress): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send("music:migration-progress", progress);
    }
  }
}

async function runBackgroundMigration(
  source: ParsedSourcePlaylist
): Promise<MusicMigrationProgress> {
  const jobId = uuidv4();
  const entityKind = source.entityKind ?? "playlist";
  const localPlaylistId = `local-${entityKind}-${createHash("sha256")
    .update(
      source.sourceKey ??
        JSON.stringify([source.sourcePlatform, source.title, source.tracks])
    )
    .digest("hex")
    .slice(0, 20)}`;

  if (
    entityKind === "playlist" &&
    !(await musicStore.getLocalPlaylists()).some(
      (playlist) => playlist.id === localPlaylistId
    )
  ) {
    await serializeWrite(() =>
      musicStore.upsertLocalPlaylist({
        id: localPlaylistId,
        title: source.title,
        subtitle: `Migrada de ${source.sourcePlatform.toUpperCase()}`,
        artworkUrl: source.artworkUrl,
        source: "local",
        sourcePlatform: source.sourcePlatform,
        tracks: [],
        trackCount: 0,
        createdAt: Date.now(),
      })
    );
  } else if (entityKind === "artist") {
    await musicStore.saveArtist({
      id: localPlaylistId,
      name: source.artistName || source.title,
      artworkUrl: source.artworkUrl,
    });
  } else if (entityKind === "album") {
    await musicStore.saveAlbum({
      id: localPlaylistId,
      title: source.title,
      artist: source.artistName || source.tracks[0]?.artist || "",
      artworkUrl: source.artworkUrl,
      tracks: [],
    });
  }

  const progress: MusicMigrationProgress = {
    jobId,
    sourcePlatform: source.sourcePlatform,
    entityKind,
    playlistTitle: source.title,
    localPlaylistId,
    status: "running",
    resolved: 0,
    total: source.tracks.length,
    matchedCount: 0,
    importedCount: 0,
    sourceTotal: source.sourceTotal,
    sourceComplete:
      source.sourceComplete ?? ["csv", "m3u"].includes(source.sourcePlatform),
    sourceWarning: source.sourceWarning,
    unmatched: [],
  };
  broadcastMigration({ ...progress });

  void (async () => {
    try {
      const notify = () =>
        broadcastMigration({ ...progress, unmatched: [...progress.unmatched] });
      const matchedTracks = await resolveMigration(
        source,
        progress,
        (query, limit) => ytMusicEngine.searchTracks(query, limit, true),
        notify,
        {
          fallbackSearch: (query, limit) =>
            searchYtMusicInnerTube(query, "videos", limit),
          concurrency: 3,
        }
      );

      // Commit one ordered snapshot, including intentional repeated occurrences.
      // Four search workers must not race read/modify/write playlist operations.
      if (entityKind === "playlist") {
        await serializeWrite(() =>
          musicStore.upsertLocalPlaylist({
            id: localPlaylistId,
            title: source.title,
            subtitle: `Migrada de ${source.sourcePlatform.toUpperCase()}`,
            artworkUrl: source.artworkUrl || matchedTracks[0]?.artworkUrl || "",
            source: "local",
            sourcePlatform: source.sourcePlatform,
            tracks: matchedTracks,
            trackCount: matchedTracks.length,
          })
        );
        progress.importedCount = matchedTracks.length;
      }
      for (const track of matchedTracks)
        await serializeWrite(() => musicStore.saveTrack(track));
      progress.importedCount = matchedTracks.length;

      if (entityKind === "album") {
        await musicStore.saveAlbum({
          id: localPlaylistId,
          title: source.title,
          artist: source.artistName || matchedTracks[0]?.artist || "",
          artworkUrl: source.artworkUrl || matchedTracks[0]?.artworkUrl || "",
          tracks: matchedTracks,
        });
      } else if (
        entityKind === "artist" &&
        matchedTracks[0]?.artworkUrl &&
        !source.artworkUrl
      ) {
        await musicStore.saveArtist({
          id: localPlaylistId,
          name: source.artistName || source.title,
          artworkUrl: matchedTracks[0].artworkUrl,
        });
      }

      progress.status =
        progress.sourceComplete && progress.unmatched.length === 0
          ? "completed"
          : "partial";
      broadcastMigration({ ...progress, unmatched: [...progress.unmatched] });
    } catch (error) {
      progress.status = "error";
      progress.error =
        error instanceof Error ? error.message : "Falha ao gravar a migração.";
      broadcastMigration({ ...progress, unmatched: [...progress.unmatched] });
    }
  })();

  return progress;
}

async function extractPublicPlaylistsFromProfile(
  profileUrl: string
): Promise<string[]> {
  const res = await fetch(profileUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
    },
  });
  if (!res.ok) {
    throw new Error(
      "Não foi possível acessar o perfil. Verifique se o link está público."
    );
  }
  const html = await res.text();
  const urls = new Set<string>();

  if (profileUrl.includes("spotify.com")) {
    const regex = /\/playlist\/([a-zA-Z0-9]{10,32})/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null) {
      urls.add(`https://open.spotify.com/playlist/${m[1]}`);
    }
  } else if (profileUrl.includes("music.apple.com")) {
    const regex =
      /https:\/\/music\.apple\.com\/[a-z]{2}\/playlist\/[^"'\s<>]+/gi;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null) {
      urls.add(m[0]);
    }
  }

  return Array.from(urls).slice(0, 15);
}

export async function migratePlaylistFromUrl(
  url: string
): Promise<MusicMigrationProgress> {
  const trimmed = url.trim();
  const isSpotifyProfile = /open\.spotify\.com\/user\/[^/?#]+/i.test(trimmed);
  const isAppleProfile = /music\.apple\.com\/profile\/[^/?#]+/i.test(trimmed);

  if (isSpotifyProfile || isAppleProfile) {
    const playlistUrls = await extractPublicPlaylistsFromProfile(trimmed);
    if (playlistUrls.length === 0) {
      throw new Error(
        "Nenhuma playlist pública foi encontrada nesse perfil. Deixe suas playlists públicas no Spotify/Apple Music ou cole o link direto de uma playlist ou álbum."
      );
    }
    let firstProgress: MusicMigrationProgress | null = null;
    for (const plUrl of playlistUrls) {
      try {
        const parsed = await parsePlaylistFromUrl(plUrl);
        const prog = await runBackgroundMigration(parsed);
        if (!firstProgress) firstProgress = prog;
      } catch {
        // skip individual playlist errors
      }
    }
    if (!firstProgress) {
      throw new Error(
        "Não foi possível ler as playlists públicas deste perfil. Tente colar o link direto de uma playlist."
      );
    }
    return firstProgress;
  }

  const parsed = await parsePlaylistFromUrl(trimmed);
  return runBackgroundMigration(parsed);
}

export async function migratePlaylistFromFile(
  fileName: string,
  content: string
): Promise<MusicMigrationProgress> {
  const lower = fileName.toLowerCase();
  const parsed =
    lower.endsWith(".m3u") || lower.endsWith(".m3u8")
      ? parseM3uPlaylist(fileName, content)
      : parseCsvPlaylist(fileName, content);
  return runBackgroundMigration(parsed);
}

export async function syncLocalPlaylistToYtMusic(
  playlistId: string
): Promise<{ ok: boolean; error?: string }> {
  const state = ytMusicEngine.getState();
  if (!state.isSignedIn) {
    return {
      ok: false,
      error:
        "Conecte sua conta Google na aba Music para sincronizar com o YouTube Music.",
    };
  }
  const playlists = await musicStore.getLocalPlaylists();
  const target = playlists.find((p) => p.id === playlistId);
  if (!target) {
    return { ok: false, error: "Playlist local não encontrada." };
  }
  return { ok: true };
}
