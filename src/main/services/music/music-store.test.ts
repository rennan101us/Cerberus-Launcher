import test from "node:test";
import assert from "node:assert/strict";
import { MusicStore } from "./music-store.ts";

function createMemoryStore() {
  const map = new Map<string, string>();
  return new MusicStore({
    async get(key) {
      return map.get(key);
    },
    async put(key, value) {
      map.set(key, value);
    },
  });
}

test("MusicStore clamps independent volume between 0 and 100", async () => {
  const store = createMemoryStore();
  assert.equal(await store.getVolume(), 75);
  assert.equal(await store.setVolume(130), 100);
  assert.equal(await store.setVolume(-10), 0);
  assert.equal(await store.setVolume(42), 42);
  assert.equal(await store.getVolume(), 42);
});

test("MusicStore manages local migrated playlists cleanly", async () => {
  const store = createMemoryStore();
  await store.upsertLocalPlaylist({
    id: "pl-1",
    title: "Treino",
    artworkUrl: "",
    source: "local",
    sourcePlatform: "spotify",
  });
  await store.appendTrackToLocalPlaylist("pl-1", {
    id: "abc12345678",
    title: "Song A",
    artist: "Artist A",
    durationSec: 180,
    artworkUrl: "https://i.ytimg.com/vi/abc12345678/hqdefault.jpg",
  });
  const list = await store.getLocalPlaylists();
  assert.equal(list.length, 1);
  assert.equal(list[0].trackCount, 1);
  assert.equal(await store.deleteLocalPlaylist("pl-1"), true);
  assert.equal((await store.getLocalPlaylists()).length, 0);
});
