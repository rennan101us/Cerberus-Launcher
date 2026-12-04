import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { collectRecommendedArtists } from "./artist-recommendation-policy.ts";
import { HISTORY_ROWS_SCRIPT } from "./google-history-script.ts";
import { verifyDiscoveryArtists } from "./artist-discovery.ts";
import type { MusicTrack } from "../../../types/ipc/music.ipc.types";

test("artist recommendations omit label channels, duplicates and already saved artists", () => {
  const track = (artist: string): MusicTrack => ({
    id: artist,
    title: "Song",
    artist,
    durationSec: 0,
    artworkUrl: "cover",
  });
  const result = collectRecommendedArtists(
    [
      track("Saved Artist"),
      track("New Artist - Topic"),
      track("New Artist"),
      track("FearlessRecords"),
      track("YouTube Music"),
      track("Other Artist"),
    ],
    ["Saved Artist"]
  );
  assert.deepEqual(
    result.map((artist) => artist.name),
    ["New Artist", "Other Artist"]
  );
});

test("Google history signals read actual song artists rather than a generic account label", () => {
  const columns = (runs: unknown[]) => ({
    musicResponsiveListItemFlexColumnRenderer: { text: { runs } },
  });
  const row = {
    data: {
      playlistItemData: { videoId: "abcdefghijk" },
      flexColumns: [
        columns([{ text: "Song" }]),
        columns([
          { text: "Song" },
          { text: " • " },
          {
            text: "Artist",
            navigationEndpoint: { browseEndpoint: { browseId: "UC123" } },
          },
        ]),
      ],
    },
    querySelector: () => null,
  };
  const result = vm.runInNewContext(HISTORY_ROWS_SCRIPT, {
    document: { querySelectorAll: () => [row] },
    URL,
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].title, "Song");
  assert.equal(result[0].artist, "Artist");
  assert.equal(result[0].id, "abcdefghijk");
});

test("public discovery requires a musical catalogue identity instead of promoting arbitrary video channels", async () => {
  const result = await verifyDiscoveryArtists(
    [
      { id: "artist-sabrina", name: "Sabrina Carpenter", artworkUrl: "" },
      { id: "artist-gaming", name: "Dan Allen Gaming", artworkUrl: "" },
    ],
    async () => ({
      artists: [{ id: "known-musician", name: "Sabrina Carpenter" }],
    })
  );
  assert.equal(result.length, 1);
  assert.equal(result[0].id, "mb-artist:known-musician");
  assert.equal(result[0].name, "Sabrina Carpenter");
});
