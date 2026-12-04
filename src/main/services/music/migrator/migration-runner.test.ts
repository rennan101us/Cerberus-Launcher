import test from "node:test";
import assert from "node:assert/strict";
import type {
  MusicMigrationProgress,
  MusicTrack,
} from "../../../../types/ipc/music.ipc.types";
import { resolveMigration } from "./migration-runner.ts";
import { matchSourceTrack } from "./track-matcher.ts";
import { readApplePlaylistItems } from "./apple-source.ts";

const track = (id: string, title: string, artist = "Artist"): MusicTrack => ({
  id,
  title,
  artist,
  durationSec: 180,
  artworkUrl: "",
});

test("parallel resolution preserves origin order and intentional repetitions", async () => {
  const items = ["Slow", "Fast", "Slow"].map((title) => ({
    title,
    artist: "Artist",
  }));
  const progress: MusicMigrationProgress = {
    jobId: "test",
    localPlaylistId: "test",
    sourcePlatform: "csv",
    playlistTitle: "Test",
    status: "running",
    resolved: 0,
    total: 3,
    matchedCount: 0,
    unmatched: [],
  };
  const result = await resolveMigration(
    { sourcePlatform: "csv", title: "Test", artworkUrl: "", tracks: items },
    progress,
    async (query) => {
      if (query.includes("Slow"))
        await new Promise((resolve) => setTimeout(resolve, 20));
      const title = query.includes("Slow") ? "Slow" : "Fast";
      return [track(title, title)];
    },
    () => {}
  );
  assert.deepEqual(
    result.map((item) => item.title),
    ["Slow", "Fast", "Slow"]
  );
  assert.equal(progress.matchedCount, 3);
  assert.equal(progress.resolved, 3);
});

test("matching rejects another artist and wrong versions without overwriting their metadata", () => {
  const source = { title: "The Song", artist: "Original Artist" };
  assert.equal(
    matchSourceTrack(source, [track("1", "The Song", "Unrelated")]).track,
    undefined
  );
  assert.equal(
    matchSourceTrack(source, [track("2", "The Song (Live)", source.artist)])
      .track,
    undefined
  );
  const correct = track("3", "The Song (Official Audio)", source.artist);
  assert.equal(matchSourceTrack(source, [correct]).track, correct);
});

test("Apple reads only ordered playlist rows and preserves repeated song IDs", () => {
  const row = {
    title: "Song",
    duration: 180000,
    contentDescriptor: { identifiers: { storeAdamID: "1" } },
    subtitleLinks: [{ title: "Artist" }],
  };
  const result = readApplePlaylistItems({
    data: [
      {
        data: {
          sections: [
            { itemKind: "header", items: [{ trackCount: 2 }] },
            { itemKind: "trackLockup", items: [row, row] },
            {
              itemKind: "recommendation",
              items: [{ title: "Not in playlist" }],
            },
          ],
        },
      },
    ],
  });
  assert.equal(result.total, 2);
  assert.equal(result.tracks.length, 2);
  assert.deepEqual(
    result.tracks.map((item) => item.sourceId),
    ["1", "1"]
  );
  assert.equal(result.tracks[0].durationSec, 180);
});

test("failed searches are counted as pending with original positions", async () => {
  const progress: MusicMigrationProgress = {
    jobId: "test",
    localPlaylistId: "test",
    sourcePlatform: "csv",
    playlistTitle: "Test",
    status: "running",
    resolved: 0,
    total: 1,
    matchedCount: 0,
    unmatched: [],
  };
  await resolveMigration(
    {
      sourcePlatform: "csv",
      title: "Test",
      artworkUrl: "",
      tracks: [{ title: "Song", artist: "Artist" }],
    },
    progress,
    async () => {
      throw new Error("Network");
    },
    () => {}
  );
  assert.equal(progress.resolved, 1);
  assert.equal(progress.matchedCount, 0);
  assert.equal(progress.unmatched[0].position, 1);
  assert.match(progress.unmatched[0].reason!, /temporária/);
});
