import type {
  MusicAlbum,
  MusicArtistDetails,
  MusicArtistRecommendations,
  MusicNovidadesCategory,
  MusicPodcastChannel,
  MusicPodcastDetails,
  MusicPodcastEpisode,
  MusicPodcastShelf,
  MusicRadioShelf,
  MusicUserLibrary,
} from "../../../../types/ipc/music.ipc.types";

export const musicUiCache: {
  library: MusicUserLibrary | null;
  novidades: MusicNovidadesCategory[] | null;
  novidadesPage: number;
  radioShelves: MusicRadioShelf[] | null;
  radioPage: number;
  podcastShelves: MusicPodcastShelf[] | null;
  podcastPage: number;
  savedPodcasts: MusicPodcastChannel[] | null;
  savedPodcastFeed: MusicPodcastEpisode[] | null;
  recommendedArtists: MusicArtistRecommendations | null;
  artistDetails: Map<string, MusicArtistDetails>;
  albumDetails: Map<string, MusicAlbum>;
  podcastDetails: Map<string, MusicPodcastDetails>;
} = {
  library: null,
  novidades: null,
  novidadesPage: 0,
  radioShelves: null,
  radioPage: 0,
  podcastShelves: null,
  podcastPage: 0,
  savedPodcasts: null,
  savedPodcastFeed: null,
  recommendedArtists: null,
  artistDetails: new Map(),
  albumDetails: new Map(),
  podcastDetails: new Map(),
};
