import { useEffect, useState } from "react";
import type {
  MusicArtist,
  MusicArtistRecommendations,
} from "../../../../types/ipc/music.ipc.types";
import { HorizontalFocusGroup } from "../../components/common/horizontal-focus-group";
import type { FocusOverrides } from "../../services";
import { MusicButton } from "./music-button";
import { musicUiCache } from "./music-ui-cache";

export function MusicRecommendedArtists({
  signedIn,
  savedCount,
  onOpenArtist,
}: {
  signedIn: boolean;
  savedCount: number;
  onOpenArtist: (artist: MusicArtist) => void;
}) {
  const [result, setResult] = useState<MusicArtistRecommendations | null>(
    () => musicUiCache.recommendedArtists
  );
  const [loading, setLoading] = useState(!musicUiCache.recommendedArtists);

  useEffect(() => {
    if (musicUiCache.recommendedArtists) {
      setResult(musicUiCache.recommendedArtists);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    window.electron
      .musicGetRecommendedArtists()
      .then((data) => {
        if (active) {
          musicUiCache.recommendedArtists = data;
          setResult(data);
        }
      })
      .catch(() => {
        if (active) setResult(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [signedIn, savedCount]);

  if (!loading && (!result || result.artists.length === 0)) {
    return null;
  }

  const artists = result?.artists ?? [];
  const regionOverrides: FocusOverrides | undefined =
    savedCount > 0
      ? {
          down: {
            type: "region",
            regionId: "music-saved-artists-grid",
            entryDirection: "down",
          },
        }
      : undefined;

  return (
    <section
      className="bp-music-detail-section"
      aria-label="Artistas recomendados"
    >
      <h2>Artistas recomendados</h2>
      {loading && !result ? (
        <p className="bp-music-empty">Carregando...</p>
      ) : (
        <HorizontalFocusGroup
          asChild
          regionId="music-recommended-artists"
          autoScrollMode="item"
          navigationOverrides={regionOverrides}
        >
          <div className="bp-music-carousel">
            {artists.map((artist, index) => {
              let itemOverrides: FocusOverrides | undefined;
              if (artists.length === 1) {
                itemOverrides = {
                  left: { type: "block" },
                  right: { type: "block" },
                };
              } else if (index === 0) {
                itemOverrides = {
                  left: {
                    type: "item",
                    itemId: `music-recommended-artist-${artists.length - 1}`,
                  },
                };
              } else if (index === artists.length - 1) {
                itemOverrides = {
                  right: {
                    type: "item",
                    itemId: "music-recommended-artist-0",
                  },
                };
              }

              return (
                <MusicButton
                  key={artist.id}
                  focusId={`music-recommended-artist-${index}`}
                  navigationOverrides={itemOverrides}
                  menuTarget={{ kind: "artist", artist }}
                  className="bp-music-yt-card bp-music-yt-card--artist"
                  onClick={() => onOpenArtist(artist)}
                >
                  <div className="bp-music-yt-card__art">
                    {artist.artworkUrl ? (
                      <img src={artist.artworkUrl} alt="" />
                    ) : (
                      <span>{artist.name.slice(0, 2)}</span>
                    )}
                  </div>
                  <strong>{artist.name}</strong>
                </MusicButton>
              );
            })}
          </div>
        </HorizontalFocusGroup>
      )}
    </section>
  );
}
