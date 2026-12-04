import test from "node:test";
import assert from "node:assert/strict";
import { fetchTrackLyrics, parseSyncedLrc } from "./lyrics-service.ts";

test("parseSyncedLrc parses timestamps and sorts lines chronologically", () => {
  const sample = `
[00:12.50] Second line
[00:05.00] First line
[01:02.250] Third line
  `;
  const lines = parseSyncedLrc(sample);
  assert.equal(lines.length, 3);
  assert.deepEqual(lines[0], { timeSec: 5, text: "First line" });
  assert.deepEqual(lines[1], { timeSec: 12.5, text: "Second line" });
  assert.deepEqual(lines[2], { timeSec: 62.25, text: "Third line" });
});

test("a transient empty response does not hide lyrics loaded later by either player", async () => {
  const originalFetch = globalThis.fetch;
  const track = { id: "retry-lyrics", title: "Song", artist: "Artist", durationSec: 120, artworkUrl: "" };
  globalThis.fetch = async () => new Response(null, { status: 404 });
  try {
    const initial = await fetchTrackLyrics(track, async () => "");
    assert.equal(initial.lines.length, 0);
    const loaded = await fetchTrackLyrics(track, async () => "The lyrics are now ready");
    assert.equal(loaded.source, "ytmusic");
    assert.equal(loaded.lines[0].text, "The lyrics are now ready");
    const shared = await fetchTrackLyrics(track, async () => "");
    assert.deepEqual(shared, loaded);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
