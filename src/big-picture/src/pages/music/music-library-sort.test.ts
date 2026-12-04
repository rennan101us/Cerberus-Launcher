import assert from "node:assert/strict";
import { it } from "node:test";
import type { MusicTrack } from "../../../../types/ipc/music.ipc.types";
import { sortLibraryTracks } from "./music-library-sort.js";

const tracks = [
  { id: "a", title: "Bossa", artist: "Zélia", album: "Águas" },
  { id: "b", title: "Amanhã", artist: "Zélia", album: "Águas" },
  { id: "c", title: "Canção", artist: "Ana", album: "Vento", savedAt: 3 },
  { id: "d", title: "Dia", artist: "Bia", savedAt: 1 },
].map((track): MusicTrack => ({ ...track, durationSec: 0, artworkUrl: "" }));

it("sorts the library in all four modes without changing its stored order", () => {
  assert.deepEqual(sortLibraryTracks(tracks, "album").map((track) => track.id), ["d", "b", "a", "c"]);
  assert.deepEqual(sortLibraryTracks(tracks, "title").map((track) => track.id), ["b", "a", "c", "d"]);
  assert.deepEqual(sortLibraryTracks(tracks, "artist").map((track) => track.id), ["c", "d", "b", "a"]);
  assert.deepEqual(sortLibraryTracks(tracks, "recent").map((track) => track.id), ["c", "d", "a", "b"]);
  assert.deepEqual(tracks.map((track) => track.id), ["a", "b", "c", "d"]);
});
