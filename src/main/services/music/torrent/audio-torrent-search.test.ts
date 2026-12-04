import test from "node:test";
import assert from "node:assert/strict";
import {
  resetIndexerCircuitBreakers,
  scoreAudioCandidate,
  searchFmhyAudioTorrents,
} from "./audio-torrent-search.js";
import type {
  AudioIndexerAdapter,
  AudioTorrentCandidate,
} from "./audio-torrent-types.js";

function makeCand(
  partial: Partial<AudioTorrentCandidate>
): AudioTorrentCandidate {
  return {
    title: "Pink Floyd - The Dark Side of the Moon [FLAC]",
    magnetUri: "magnet:?xt=urn:btih:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    infoHash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    seeders: 25,
    leechers: 2,
    sizeBytes: 350 * 1024 * 1024,
    formatHint: "FLAC",
    bitrateKbps: 1000,
    indexerId: "tpb-music",
    ...partial,
  };
}

test("cascades to next indexer when earlier indexers fail", async () => {
  resetIndexerCircuitBreakers();
  const failingIndexer: AudioIndexerAdapter = {
    id: "failing-1",
    label: "Failing 1",
    tier: "general",
    async search() {
      throw new Error("timeout");
    },
  };
  const workingIndexer: AudioIndexerAdapter = {
    id: "working-2",
    label: "Working 2",
    tier: "general",
    async search() {
      return [makeCand({ indexerId: "working-2" })];
    },
  };

  const results = await searchFmhyAudioTorrents(
    { artist: "Pink Floyd", album: "The Dark Side of the Moon", title: "Time" },
    { indexers: [failingIndexer, workingIndexer], enablePreDb: false }
  );

  assert.equal(results.length, 1);
  assert.equal(results[0].indexerId, "working-2");
});

test("blocks software/crack releases and prioritizes FLAC with higher seeders", () => {
  const query = {
    artist: "Metallica",
    album: "Master of Puppets",
    title: "Battery",
  };
  const fakeSoftware = makeCand({
    title: "Metallica Master of Puppets FitGirl Repack Crack Setup.exe",
    infoHash: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    seeders: 500,
  });
  const mp3 = makeCand({
    title: "Metallica - Master of Puppets [MP3 320kbps]",
    infoHash: "cccccccccccccccccccccccccccccccccccccccc",
    formatHint: "MP3",
    bitrateKbps: 320,
    seeders: 15,
  });
  const flac = makeCand({
    title: "Metallica - Master of Puppets [FLAC]",
    infoHash: "dddddddddddddddddddddddddddddddddddddddd",
    formatHint: "FLAC",
    bitrateKbps: 1000,
    seeders: 20,
  });

  assert.ok(scoreAudioCandidate(query, fakeSoftware) < 0);
  assert.ok(scoreAudioCandidate(query, flac) > scoreAudioCandidate(query, mp3));
});

test("falls back to specialized FMHY indexers when general indexers return nothing", async () => {
  resetIndexerCircuitBreakers();
  const emptyGeneral: AudioIndexerAdapter = {
    id: "gen-empty",
    label: "Empty General",
    tier: "general",
    async search() {
      return [];
    },
  };
  const metalSpecialized: AudioIndexerAdapter = {
    id: "metal-tracker",
    label: "Metal Tracker",
    tier: "specialized",
    async search() {
      return [
        makeCand({
          title: "Gojira - From Mars to Sirius [FLAC]",
          infoHash: "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
          indexerId: "metal-tracker",
          seeders: 12,
        }),
      ];
    },
  };

  const results = await searchFmhyAudioTorrents(
    { artist: "Gojira", album: "From Mars to Sirius", title: "Flying Whales" },
    { indexers: [emptyGeneral, metalSpecialized], enablePreDb: false }
  );

  assert.equal(results.length, 1);
  assert.equal(results[0].indexerId, "metal-tracker");
});
