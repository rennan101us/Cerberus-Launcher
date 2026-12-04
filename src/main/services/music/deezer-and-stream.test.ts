import assert from "node:assert/strict";
import test from "node:test";
import { audioStreamProxy } from "./audio-stream-proxy.js";
import { resolveDirectAudioStream } from "./audio-stream-resolver.js";
import {
  getDeezerAlbumDetails,
  getDeezerArtistDetails,
  getDeezerChartArtists,
  getDeezerRadioShelves,
} from "./deezer-catalogue.js";

test("Deezer catalogue loads major artists, albums, charts, and radios with HD covers", async () => {
  const [lp, met, drake, charts, radios] = await Promise.all([
    getDeezerArtistDetails("Linkin Park"),
    getDeezerArtistDetails("Metallica"),
    getDeezerArtistDetails("Drake"),
    getDeezerChartArtists(6),
    getDeezerRadioShelves(0, 2),
  ]);

  assert.ok(lp && lp.topTracks.length > 5 && lp.albums.length > 5 && lp.artworkUrl.startsWith("http"));
  assert.ok(met && met.topTracks.length > 5 && met.albums.length > 5 && met.artworkUrl.startsWith("http"));
  assert.ok(drake && drake.topTracks.length > 5 && drake.albums.length > 5 && drake.artworkUrl.startsWith("http"));
  assert.ok(charts.length > 0 && charts[0].artworkUrl.startsWith("http"));
  assert.ok(radios.length > 0 && radios[0].tracks.length > 0);

  const album = await getDeezerAlbumDetails(lp.albums[0].title, "Linkin Park", lp.albums[0].id);
  assert.ok(album && (album.tracks?.length ?? 0) > 0 && album.artworkUrl.startsWith("http"));
});

test("Audio stream resolver + local HTTP proxy delivers playable audio bytes with Range support", async () => {
  try {
    const stream = await resolveDirectAudioStream("eVTXPUF4Oz4");
    assert.ok(stream && stream.url.startsWith("http://127.0.0.1:"), "Expected proxied local stream URL");

    const res = await fetch(stream.url, { headers: { Range: "bytes=0-1023" } });
    assert.ok(res.status === 206 || res.status === 200, `Expected 206/200, got ${res.status}`);
    const bytes = (await res.arrayBuffer()).byteLength;
    assert.ok(bytes > 0, "Expected non-empty audio payload");
  } finally {
    audioStreamProxy.dispose();
  }
});
