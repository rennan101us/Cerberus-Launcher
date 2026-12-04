import type {
  MusicAlbum,
  MusicArtist,
  TransferLibrarySummary,
  TransferPlatform,
  TransferSelection,
} from "../../../../../types/ipc/music.ipc.types";
import type { ParsedSourcePlaylist, ParsedSourceTrack } from "../source-parsers";

export interface ConnectorStatus {
  platform: TransferPlatform;
  connected: boolean;
  accountName?: string;
}

export interface TransferPayload {
  platform: TransferPlatform;
  artists: MusicArtist[];
  albums: Array<MusicAlbum & { sourceTracks?: ParsedSourceTrack[] }>;
  likedTracks: ParsedSourceTrack[];
  playlists: ParsedSourcePlaylist[];
}

export interface MusicSourceConnector {
  readonly platform: TransferPlatform;
  getStatus(): Promise<ConnectorStatus>;
  connect(): Promise<ConnectorStatus>;
  disconnect(): Promise<void>;
  fetchSummary(): Promise<TransferLibrarySummary>;
  fetchSelection(selection: TransferSelection): Promise<TransferPayload>;
}
