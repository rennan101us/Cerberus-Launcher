import test from "node:test";
import assert from "node:assert/strict";
import type { MusicTrack } from "../../../../types/ipc/music.ipc.types";
import { matchSourceTrack } from "./track-matcher.ts";

const track = (
  id: string,
  title: string,
  artist: string,
  durationSec = 200
): MusicTrack => ({
  id,
  title,
  artist,
  durationSec,
  artworkUrl: "",
});

test("matches tracks with benign tags like Remastered and feat.", () => {
  const source = {
    title: "Get Lucky (feat. Pharrell Williams) - Radio Edit",
    artist: "Daft Punk, Pharrell Williams",
    durationSec: 248,
  };
  const candidate = track("yt1", "Get Lucky", "Daft Punk - Topic", 249);
  assert.equal(matchSourceTrack(source, [candidate]).track?.id, "yt1");
});

test("matches Unicode CJK and Cyrillic titles without stripping characters", () => {
  const source = {
    title: "紅蓮華",
    artist: "LiSA",
    durationSec: 237,
  };
  const candidate = track("yt2", "紅蓮華", "LiSA", 238);
  assert.equal(matchSourceTrack(source, [candidate]).track?.id, "yt2");
});

test("matches VEVO channel names and tolerates 15s music video intro difference", () => {
  const source = {
    title: "Blinding Lights",
    artist: "The Weeknd",
    durationSec: 200,
  };
  const candidate = track(
    "yt3",
    "The Weeknd - Blinding Lights (Official Audio)",
    "TheWeekndVEVO",
    215
  );
  assert.equal(matchSourceTrack(source, [candidate]).track?.id, "yt3");
});

test("still rejects wrong version modifiers like Live or Remix", () => {
  const source = {
    title: "Numb",
    artist: "Linkin Park",
    durationSec: 187,
  };
  const live = track("yt4", "Numb (Live)", "Linkin Park", 190);
  const remix = track("yt5", "Numb (Remix)", "Linkin Park", 188);
  assert.equal(matchSourceTrack(source, [live, remix]).track, undefined);
});
