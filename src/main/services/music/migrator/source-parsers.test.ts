import test from "node:test";
import assert from "node:assert/strict";
import {
  detectPlaylistPlatform,
  parseCsvPlaylist,
  parseM3uPlaylist,
} from "./source-parsers.ts";

test("detectPlaylistPlatform identifies Spotify, Deezer, and Apple Music URLs", () => {
  assert.equal(
    detectPlaylistPlatform("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"),
    "spotify"
  );
  assert.equal(
    detectPlaylistPlatform("https://www.deezer.com/br/playlist/908622995"),
    "deezer"
  );
  assert.equal(
    detectPlaylistPlatform("https://music.apple.com/us/playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb"),
    "apple"
  );
  assert.equal(detectPlaylistPlatform("https://example.com/foo"), null);
});

test("parseCsvPlaylist parses Exportify-like CSV files", () => {
  const csv = `Track Name,Artist Name\n"Blinding Lights","The Weeknd"\n"Starboy","The Weeknd"`;
  const parsed = parseCsvPlaylist("my-hits.csv", csv);
  assert.equal(parsed.title, "my-hits");
  assert.equal(parsed.tracks.length, 2);
  assert.deepEqual(parsed.tracks[0], {
    title: "Blinding Lights",
    artist: "The Weeknd",
  });
});

test("parseM3uPlaylist parses EXTINF entries", () => {
  const m3u = `#EXTM3U\n#EXTINF:200,Daft Punk - Get Lucky\n/music/get-lucky.mp3`;
  const parsed = parseM3uPlaylist("party.m3u", m3u);
  assert.equal(parsed.title, "party");
  assert.equal(parsed.tracks.length, 1);
  assert.deepEqual(parsed.tracks[0], {
    artist: "Daft Punk",
    title: "Get Lucky",
  });
});
