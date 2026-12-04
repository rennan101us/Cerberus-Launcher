import test from "node:test";
import assert from "node:assert/strict";
import {
  collectCataloguePages,
  createCatalogueClient,
  type CatalogueRequest,
} from "./catalogue-client.ts";
import {
  getAppleCatalogueArtist,
  getAppleCatalogueAlbum,
  type AppleCatalogueRequest,
} from "./apple-catalogue.ts";
import { resolveCataloguePlayback } from "./catalogue-playback.ts";
import type { MusicTrack } from "../../../types/ipc/music.ipc.types";

test("catalogue pagination advances by received rows, including short non-final pages", async () => {
  const offsets: string[] = [];
  const request: CatalogueRequest = async (_path, params) => {
    offsets.push(params!.offset);
    return {
      "recording-count": 3,
      recordings:
        params!.offset === "0" ? [{ id: "a" }, { id: "b" }] : [{ id: "c" }],
    };
  };
  assert.equal(
    (
      await collectCataloguePages(
        request,
        "recording",
        {},
        "recordings",
        "recording-count"
      )
    ).length,
    3
  );
  assert.deepEqual(offsets, ["0", "2"]);
});

test("catalogue rejects an empty truncated page and repeated pages", async () => {
  await assert.rejects(
    collectCataloguePages(
      async () => ({ count: 2, rows: [] }),
      "recording",
      {},
      "rows",
      "count"
    ),
    /incompleta/
  );
  await assert.rejects(
    collectCataloguePages(
      async () => ({ count: 2, rows: [{ id: "same" }] }),
      "recording",
      {},
      "rows",
      "count"
    ),
    /repetiu/
  );
});

test("catalogue client serializes concurrent calls and retries transient failures", async () => {
  let concurrent = 0,
    max = 0,
    calls = 0;
  const fetcher: typeof fetch = async () => {
    concurrent++;
    max = Math.max(max, concurrent);
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 2));
    concurrent--;
    return new Response(JSON.stringify({ ok: true }), {
      status: calls === 1 ? 503 : 200,
    });
  };
  const request = createCatalogueClient(fetcher, 0);
  await Promise.all([request("artist"), request("recording")]);
  assert.equal(max, 1);
  assert.equal(calls, 3);
});

const album = {
  wrapperType: "collection",
  collectionId: 10,
  collectionName: "Album",
  artistName: "Artist",
  trackCount: 2,
};
const rows = [
  album,
  {
    wrapperType: "track",
    collectionId: 10,
    artistId: 1,
    trackId: 12,
    trackName: "Last",
    artistName: "Artist",
    discNumber: 2,
    trackNumber: 1,
  },
  {
    wrapperType: "track",
    collectionId: 10,
    artistId: 1,
    trackId: 11,
    trackName: "First",
    artistName: "Artist",
    discNumber: 1,
    trackNumber: 1,
  },
];
test("Apple album loads every disc in original track order", async () => {
  const loaded = await getAppleCatalogueAlbum(
    "Album",
    "Artist",
    "apple-album:10",
    async () => rows
  );
  assert.deepEqual(
    loaded.tracks?.map((track) => track.title),
    ["First", "Last"]
  );
  assert.equal(loaded.catalogueComplete, true);
});
test("Apple refuses to label a truncated album complete", async () => {
  await assert.rejects(
    getAppleCatalogueAlbum("Album", "Artist", "apple-album:10", async () =>
      rows.slice(0, 2)
    ),
    /parcialmente/
  );
});
test("Apple artist includes full verified album contents instead of a search preview", async () => {
  const request: AppleCatalogueRequest = async (params) =>
    params.entity === "album"
      ? [{ wrapperType: "artist", artistId: 1, artistName: "Artist" }, album]
      : rows;
  const result = await getAppleCatalogueArtist(
    "Artist",
    "apple-artist:1",
    request
  );
  assert.equal(result.albums.length, 1);
  assert.equal(result.topTracks.length, 2);
  assert.equal(result.catalogueComplete, true);
});
test("catalogue playback resolves a playable identity and preserves artist, album and queue identity", async () => {
  const source: MusicTrack = {
    id: "apple-song:1",
    source: "catalogue",
    title: "Song",
    artist: "Artist",
    album: "Album",
    durationSec: 180,
    artworkUrl: "cover",
    artistId: "apple-artist:1",
  };
  const resolved = await resolveCataloguePlayback(source, async () => [
    { ...source, source: "ytmusic", id: "abcdefghijk" },
  ]);
  assert.equal(resolved.id, "abcdefghijk");
  assert.equal(resolved.catalogueId, source.id);
  assert.equal(resolved.album, "Album");
  assert.equal(resolved.artistId, source.artistId);
  await assert.rejects(
    resolveCataloguePlayback(source, async () => []),
    /gravação/
  );
});
