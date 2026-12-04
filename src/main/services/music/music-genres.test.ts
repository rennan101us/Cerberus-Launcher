import { lookupKnownArtistGenres } from "./music-artist-genres.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  matchesMusicGenre,
  MUSIC_GENRES,
  type MusicGenre,
} from "../../../shared/music-genres.ts";

test("genre filters recognize localized names and avoid partial words", () => {
  for (const [id, name] of Object.entries(MUSIC_GENRES)) {
    assert.ok(matchesMusicGenre(name, id as MusicGenre));
  }
  assert.ok(matchesMusicGenre("Música Popular Brasileira", "mpb"));
  assert.ok(matchesMusicGenre("Funk carioca", "funk"));
  assert.equal(matchesMusicGenre("Bluegrass", "blues"), false);
  assert.equal(matchesMusicGenre("Funky", "funk"), false);
});

test("local classifications supplement generic catalogue labels", () => {
  assert.deepEqual(lookupKnownArtistGenres("Luiz Gonzaga - Topic"), ["forro"]);
  assert.deepEqual(lookupKnownArtistGenres("Chitãozinho e Xororó"), [
    "sertanejo",
  ]);
  assert.deepEqual(lookupKnownArtistGenres("João Gilberto"), [
    "mpb",
    "bossa-nova",
  ]);
  assert.deepEqual(lookupKnownArtistGenres("Unknown"), []);
});
