import assert from "node:assert/strict";
import test from "node:test";
import type { MusicTrack } from "../../../types/ipc/music.ipc.types";
import {
  cleanAndDeduplicateArtistTracks,
  filterOfficialReleases,
  filterPureMusicTracks,
} from "./music-content-filter.js";

const mkTrack = (
  id: string,
  title: string,
  artist: string,
  durationSec = 210
): MusicTrack => ({
  id,
  title,
  artist,
  durationSec,
  artworkUrl: "",
});

test("filterOfficialReleases keeps official artist, Topic, VEVO, and label uploads only", () => {
  const input = [
    mkTrack("1", "Pittsburgh", "The Amity Affliction - Topic"),
    mkTrack("2", "Pittsburgh (Drum Cover)", "RandomDrummer99"),
    mkTrack("3", "New Single (Official Video)", "Roadrunner Records"),
    mkTrack("4", "REACTION to The Amity Affliction!", "ReactChannel"),
    mkTrack("5", "Pittsburgh (Lyrics)", "LyricsWorld"),
  ];
  const out = filterOfficialReleases(input, "The Amity Affliction", 10);
  assert.deepEqual(
    out.map((t) => t.id),
    ["1", "3"]
  );
  assert.equal(out[0].artist, "The Amity Affliction");
});

test("filterPureMusicTracks rejects podcasts, gameplay, news, and 2h talks", () => {
  const input = [
    mkTrack("a", "Synthwave Nights", "The Midnight - Topic", 240),
    mkTrack("b", "Flow Games Podcast #200", "Flow Games", 7200),
    mkTrack("c", "Elden Ring Gameplay Walkthrough", "GamerTV", 1800),
    mkTrack("d", "Lo-Fi Study Beats", "ChilledCow Records", 180),
  ];
  const out = filterPureMusicTracks(input, 10);
  assert.deepEqual(
    out.map((t) => t.id),
    ["a", "d"]
  );
});

test("cleanAndDeduplicateArtistTracks removes remixes, third-party versions, and duplicates", () => {
  const input = [
    mkTrack("1", "Pittsburgh (Live at Brixton)", "The Amity Affliction"),
    mkTrack("2", "Pittsburgh", "The Amity Affliction"),
    mkTrack("3", "Pittsburgh (Remastered 2022)", "The Amity Affliction"),
    mkTrack("4", "Pittsburgh (DJ Someone Remix)", "The Amity Affliction"),
    mkTrack("5", "Pittsburgh", "Cover Band Tribute"),
    mkTrack("6", "Don't Lean on Me", "The Amity Affliction"),
  ];
  const out = cleanAndDeduplicateArtistTracks(input, "The Amity Affliction");
  assert.deepEqual(
    out.map((t) => t.id),
    ["2", "6"]
  );
});
