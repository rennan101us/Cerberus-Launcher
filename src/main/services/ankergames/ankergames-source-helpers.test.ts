import assert from "node:assert/strict";
import test from "node:test";
import {
  compareGameVersions,
  isAnkerGamesSource,
  isAnkerGamesUrl,
  parseAnkerGamePageHtml,
  parseAnkerSearchHtml,
  parseAnkerVersion,
} from "./ankergames-source-helpers.ts";

test("isAnkerGamesUrl and isAnkerGamesSource detect ankergames.net", () => {
  assert.equal(isAnkerGamesUrl("https://ankergames.net"), true);
  assert.equal(isAnkerGamesUrl("https://www.ankergames.net/game/test"), true);
  assert.equal(isAnkerGamesUrl("https://www.skidrowcodex.net"), false);
  assert.equal(
    isAnkerGamesSource({ url: "https://ankergames.net", name: "ankergames.net" }),
    true
  );
});

test("parseAnkerVersion extracts semantic and build versions", () => {
  assert.equal(parseAnkerVersion("Cyberpunk 2077 v2.13a"), "v2.13a");
  assert.equal(parseAnkerVersion("Elden Ring Build 15482910"), "Build 15482910");
  assert.equal(parseAnkerVersion("Version: 1.04.2"), "1.04.2");
  assert.equal(parseAnkerVersion("No version here"), null);
});

test("compareGameVersions detects newer, equal, and older versions", () => {
  assert.ok(compareGameVersions("v1.0.2", "v1.0.3") > 0);
  assert.ok(compareGameVersions("v1.9", "v1.10") > 0);
  assert.ok(compareGameVersions("Build 15482910", "Build 16000000") > 0);
  assert.equal(compareGameVersions("v2.1", "v2.1"), 0);
  assert.ok(compareGameVersions("v2.1", "v2.0") < 0);
});

test("parseAnkerSearchHtml and parseAnkerGamePageHtml extract game links and metadata", () => {
  const searchHtml = `
    <div class="card"><a href="/game/cyberpunk-2077">Cyberpunk 2077 v2.13</a></div>
  `;
  const searchResults = parseAnkerSearchHtml(searchHtml);
  assert.equal(searchResults.length, 1);
  assert.equal(searchResults[0].url, "https://ankergames.net/game/cyberpunk-2077");
  assert.equal(searchResults[0].version, "v2.13");

  const pageHtml = `
    <h1>Cyberpunk 2077 v2.13</h1>
    <p>File Size: 78.5 GB</p>
    <a href="magnet:?xt=urn:btih:abcdef123456">Torrent</a>
    <a href="https://gofile.io/d/xyz999">Direct</a>
  `;
  const parsed = parseAnkerGamePageHtml(
    pageHtml,
    "https://ankergames.net/game/cyberpunk-2077",
    "Cyberpunk 2077"
  );
  assert.equal(parsed.version, "v2.13");
  assert.equal(parsed.fileSize, "78.5 GB");
  assert.deepEqual(parsed.uris, [
    "magnet:?xt=urn:btih:abcdef123456",
    "https://gofile.io/d/xyz999",
  ]);
});
