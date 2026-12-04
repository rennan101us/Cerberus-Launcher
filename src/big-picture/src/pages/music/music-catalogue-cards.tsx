import type {
  MusicAlbum,
  MusicTrack,
} from "../../../../types/ipc/music.ipc.types";
import { MusicButton } from "./music-button";
import type { MusicTrackNavigation } from "./music-track-links";

export function MusicTrackCard({
  track,
  queue,
  onPlay,
}: MusicTrackNavigation & {
  track: MusicTrack;
  queue: MusicTrack[];
  onPlay: (track: MusicTrack, queue: MusicTrack[]) => void;
  onAdd?: (track: MusicTrack) => void;
}) {
  return (
    <div className="bp-music-yt-card-wrap bp-sonora-card">
      <MusicButton
        className="bp-music-yt-card"
        menuTarget={{ kind: "track", track, source: "home" }}
        onClick={() => onPlay(track, queue)}
      >
        <div className="bp-music-yt-card__art">
          {track.artworkUrl ? (
            <img src={track.artworkUrl} alt="" loading="lazy" />
          ) : (
            <div className="bp-sonora-card__fallback">
              {track.title.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>
        <strong>{track.title}</strong>
        <span className="bp-sonora-card__sub">{track.artist}</span>
      </MusicButton>
    </div>
  );
}

export function MusicAlbumCard({
  album,
  onOpen,
}: {
  album: MusicAlbum;
  onOpen: (album: MusicAlbum) => void;
  onOpenArtist?: (track: MusicTrack) => void;
}) {
  return (
    <div className="bp-music-yt-card-wrap bp-sonora-card">
      <MusicButton
        className="bp-music-yt-card"
        menuTarget={{ kind: "album", album }}
        onClick={() => onOpen(album)}
      >
        <div className="bp-music-yt-card__art">
          {album.artworkUrl ? (
            <img src={album.artworkUrl} alt="" loading="lazy" />
          ) : (
            <div className="bp-sonora-card__fallback">
              {album.title.slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>
        <strong>{album.title}</strong>
        <span className="bp-sonora-card__sub">
          {album.year ? `${album.year} • ${album.artist}` : album.artist}
        </span>
      </MusicButton>
    </div>
  );
}
