import test from "node:test";
import assert from "node:assert/strict";
import {
  getAudioMimeInfo,
  matchTrackInTorrentFiles,
  type TorrentFileDescriptor,
} from "./torrent-track-matcher.js";

test("picks exact track inside a multi-track FLAC album torrent", () => {
  const files: TorrentFileDescriptor[] = [
    {
      index: 0,
      name: "cover.jpg",
      path: "Dark Side/cover.jpg",
      length: 80_000,
    },
    {
      index: 1,
      name: "01 - Speak to Me.flac",
      path: "Dark Side/01 - Speak to Me.flac",
      length: 12_000_000,
    },
    {
      index: 2,
      name: "04 - Time.flac",
      path: "Dark Side/04 - Time.flac",
      length: 42_000_000,
    },
    {
      index: 3,
      name: "06 - Money.flac",
      path: "Dark Side/06 - Money.flac",
      length: 38_000_000,
    },
  ];

  const matched = matchTrackInTorrentFiles(
    files,
    "Time (2011 Remaster)",
    "Pink Floyd",
    "The Dark Side of the Moon"
  );
  assert.ok(matched);
  assert.equal(matched.index, 2);
  assert.equal(getAudioMimeInfo(matched.name)?.format, "FLAC");
});

test("ignores non-audio files and returns null when track is absent", () => {
  const files: TorrentFileDescriptor[] = [
    { index: 0, name: "readme.txt", path: "readme.txt", length: 1024 },
    {
      index: 1,
      name: "01 - Another Song.mp3",
      path: "01 - Another Song.mp3",
      length: 8_000_000,
    },
    {
      index: 2,
      name: "02 - Unrelated Track.mp3",
      path: "02 - Unrelated Track.mp3",
      length: 9_000_000,
    },
  ];

  const matched = matchTrackInTorrentFiles(files, "Bohemian Rhapsody", "Queen");
  assert.equal(matched, null);
});
