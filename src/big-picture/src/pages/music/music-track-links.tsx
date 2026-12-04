import type { MusicTrack } from "../../../../types/ipc/music.ipc.types";
import { Button } from "../../components/common/button";
import { HorizontalFocusGroup } from "../../components/common/horizontal-focus-group";
import "./music-track-links.scss";

export interface MusicTrackNavigation {
  onOpenArtist: (track: MusicTrack) => void;
  onOpenAlbum: (track: MusicTrack) => void;
}

export function MusicTrackLinks({
  track,
  onOpenArtist,
  onOpenAlbum,
}: MusicTrackNavigation & { track: MusicTrack }) {
  return (
    <HorizontalFocusGroup className="bp-music-track-links">
      <Button
        variant="link"
        size="small"
        aria-label={`Abrir artista ${track.artist}`}
        onClick={() => onOpenArtist(track)}
      >
        {track.artist}
      </Button>
      {track.album && (
        <Button
          variant="link"
          size="small"
          aria-label={`Abrir álbum ${track.album}`}
          onClick={() => onOpenAlbum(track)}
        >
          {track.album}
        </Button>
      )}
    </HorizontalFocusGroup>
  );
}
