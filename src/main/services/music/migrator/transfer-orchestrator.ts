import { createHash } from "node:crypto";
import { BrowserWindow } from "electron";
import { v4 as uuidv4 } from "uuid";
import type {
  MusicMigrationProgress,
  TransferConnectorStatus,
  TransferLibrarySummary,
  TransferPlatform,
  TransferSelection,
} from "../../../../types/ipc/music.ipc.types";
import { musicStore } from "../music-store";
import { ytMusicEngine } from "../ytmusic-engine";
import { searchYtMusicInnerTube } from "../ytmusic-innertube-search";
import { resolveMigration } from "./migration-runner";
import type { MusicSourceConnector } from "./connectors/connector-types";
import { spotifyConnector } from "./connectors/spotify-connector";
import { ytMusicConnector } from "./connectors/ytmusic-connector";
import { appleMusicConnector } from "./connectors/apple-connector";
import { soundCloudConnector } from "./connectors/soundcloud-connector";

const CONNECTORS: Record<TransferPlatform, MusicSourceConnector> = {
  spotify: spotifyConnector,
  apple: appleMusicConnector,
  soundcloud: soundCloudConnector,
  ytmusic: ytMusicConnector,
};

function broadcastProgress(progress: MusicMigrationProgress): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send("music:migration-progress", progress);
    }
  }
}

export async function getTransferConnectorStatus(
  platform: TransferPlatform
): Promise<TransferConnectorStatus> {
  return CONNECTORS[platform].getStatus();
}

export async function connectTransferSource(
  platform: TransferPlatform
): Promise<TransferConnectorStatus> {
  return CONNECTORS[platform].connect();
}

export async function disconnectTransferSource(
  platform: TransferPlatform
): Promise<void> {
  await CONNECTORS[platform].disconnect();
}

export async function getTransferSummary(
  platform: TransferPlatform
): Promise<TransferLibrarySummary> {
  return CONNECTORS[platform].fetchSummary();
}

export async function startAccountTransfer(
  platform: TransferPlatform,
  selection: TransferSelection
): Promise<MusicMigrationProgress> {
  const payload = await CONNECTORS[platform].fetchSelection(selection);
  const jobId = uuidv4();
  const totalTracks =
    payload.likedTracks.length +
    payload.playlists.reduce((acc, p) => acc + p.tracks.length, 0);

  const progress: MusicMigrationProgress = {
    jobId,
    sourcePlatform: platform === "ytmusic" ? "csv" : platform,
    entityKind: "playlist",
    playlistTitle: `Transferência ${platform.toUpperCase()}`,
    localPlaylistId: `transfer-${platform}-${jobId.slice(0, 8)}`,
    status: "running",
    resolved: 0,
    total: totalTracks + payload.artists.length + payload.albums.length,
    matchedCount: 0,
    importedCount: 0,
    sourceComplete: true,
    unmatched: [],
  };
  broadcastProgress({ ...progress });

  void (async () => {
    try {
      const notify = () =>
        broadcastProgress({ ...progress, unmatched: [...progress.unmatched] });

      for (const artist of payload.artists) {
        await musicStore.saveArtist(artist);
        progress.resolved++;
        progress.matchedCount++;
        progress.importedCount = (progress.importedCount ?? 0) + 1;
        notify();
      }

      for (const album of payload.albums) {
        await musicStore.saveAlbum(album);
        progress.resolved++;
        progress.matchedCount++;
        progress.importedCount = (progress.importedCount ?? 0) + 1;
        notify();
      }

      if (payload.likedTracks.length > 0) {
        const likedMatched = await resolveMigration(
          {
            sourcePlatform: platform === "ytmusic" ? "csv" : platform,
            title: "Músicas Curtidas",
            artworkUrl: "",
            tracks: payload.likedTracks,
          },
          progress,
          (q, limit) => ytMusicEngine.searchTracks(q, limit, true),
          notify,
          {
            fallbackSearch: (q, limit) => searchYtMusicInnerTube(q, "videos", limit),
            concurrency: 3,
            lazyCatalogueFallback: true,
          }
        );
        for (const t of likedMatched) {
          await musicStore.saveTrack(t);
          progress.importedCount = (progress.importedCount ?? 0) + 1;
        }
      }

      for (const pl of payload.playlists) {
        const matched = await resolveMigration(
          pl,
          progress,
          (q, limit) => ytMusicEngine.searchTracks(q, limit, true),
          notify,
          {
            fallbackSearch: (q, limit) => searchYtMusicInnerTube(q, "videos", limit),
            concurrency: 3,
            lazyCatalogueFallback: true,
          }
        );
        const localId = `local-playlist-${createHash("sha256")
          .update(pl.sourceKey || `${platform}:${pl.title}`)
          .digest("hex")
          .slice(0, 20)}`;
        await musicStore.upsertLocalPlaylist({
          id: localId,
          title: pl.title,
          subtitle: `Transferida de ${platform.toUpperCase()}`,
          artworkUrl: pl.artworkUrl || matched[0]?.artworkUrl || "",
          source: "local",
          sourcePlatform: platform,
          tracks: matched,
          trackCount: matched.length,
          createdAt: Date.now(),
        });
        progress.importedCount = (progress.importedCount ?? 0) + matched.length;
        notify();
      }

      progress.status = "completed";
      notify();
    } catch (err) {
      progress.status = "error";
      progress.error =
        err instanceof Error ? err.message : "Erro durante a transferência.";
      broadcastProgress({ ...progress });
    }
  })();

  return { ...progress };
}
