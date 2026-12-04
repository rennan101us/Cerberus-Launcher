import assert from "node:assert/strict";
import test from "node:test";
import type { MusicTrack } from "../../../types/ipc/music.ipc.types";
import {
  filterAndDedupePodcasts,
  isPoliticalPodcast,
} from "./podcast-filter.ts";

function makeTrack(id: string, title: string, artist: string): MusicTrack {
  return {
    id,
    title,
    artist,
    artworkUrl: "",
    durationSec: 3600,
  };
}

test("blocks political podcasts regardless of accents or party acronyms", () => {
  assert.equal(isPoliticalPodcast("Debate sobre Política e Eleições", "Canal News"), true);
  assert.equal(isPoliticalPodcast("Entrevista com deputado do PT", "Podcast BR"), true);
  assert.equal(isPoliticalPodcast("Decisão do STF hoje", "Jornal"), true);
  assert.equal(isPoliticalPodcast("Análise sobre Trump e geopolítica", "Mundo"), true);
});

test("does not falsely block non-political tech/gaming podcasts containing 'pt' or 'pl' substrings", () => {
  assert.equal(isPoliticalPodcast("TypeScript & Concept Art Podcast", "Dev Cast"), false);
  assert.equal(isPoliticalPodcast("Gameplay de Elden Ring completo", "Flow Games"), false);
});

test("filterAndDedupePodcasts removes duplicates and respects blockPolitical and limit", () => {
  const list = [
    makeTrack("1", "TypeScript Podcast", "Dev Cast"),
    makeTrack("1", "TypeScript Podcast", "Dev Cast"),
    makeTrack("2", "Eleições 2026: Análise Política", "News"),
    makeTrack("3", "Games & Cultura Pop", "NerdCast"),
  ];

  const filtered = filterAndDedupePodcasts(list, true, 10);
  assert.deepEqual(
    filtered.map((t) => t.id),
    ["1", "3"]
  );

  const unfiltered = filterAndDedupePodcasts(list, false, 2);
  assert.deepEqual(
    unfiltered.map((t) => t.id),
    ["1", "2"]
  );
});
