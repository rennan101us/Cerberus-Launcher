import assert from "node:assert/strict";
import test from "node:test";
import {
  cleanSkidrowReleaseTitle,
  extractDownloadUrisFromHtml,
  extractFileSizeFromHtml,
  isSkidrowCodexSource,
  isSkidrowCodexUrl,
  postMatchesGame,
} from "./community-source-helpers.ts";

test("isSkidrowCodexUrl and isSkidrowCodexSource detect skidrowcodex.net", () => {
  assert.equal(isSkidrowCodexUrl("https://www.skidrowcodex.net"), true);
  assert.equal(isSkidrowCodexUrl("https://skidrowcodex.net/"), true);
  assert.equal(
    isSkidrowCodexUrl("https://hydralinks.cloud/sources/fitgirl.json"),
    false
  );
  assert.equal(
    isSkidrowCodexSource({
      url: "https://www.skidrowcodex.net",
      name: "skidrowcodex.net",
    }),
    true
  );
});

test("cleanSkidrowReleaseTitle strips scene group and version suffixes", () => {
  assert.equal(
    cleanSkidrowReleaseTitle("Cyberpunk 2077 v2.5-P2P"),
    "Cyberpunk 2077"
  );
  assert.equal(
    cleanSkidrowReleaseTitle("Elden Ring + DLCs-RUNE"),
    "Elden Ring"
  );
});

test("extractFileSizeFromHtml parses release sizes", () => {
  assert.equal(extractFileSizeFromHtml("<p>Size: 78.4 GB</p>"), "78.4 GB");
  assert.equal(extractFileSizeFromHtml("<p>No size info</p>"), null);
});

test("extractDownloadUrisFromHtml extracts direct URIs and falls back to post URL for protected links", () => {
  const directHtml = `
    <a href="magnet:?xt=urn:btih:123456">Magnet</a>
    <a href="https://gofile.io/d/abc123">Gofile</a>
    <a href="https://fileguard.cc/abc">Protected</a>
  `;
  const direct = extractDownloadUrisFromHtml(
    directHtml,
    "https://www.skidrowcodex.net/game/"
  );
  assert.deepEqual(direct.directUris, [
    "magnet:?xt=urn:btih:123456",
    "https://gofile.io/d/abc123",
  ]);
  assert.equal(direct.hasProtectedLinks, true);

  const protectedOnlyHtml = `
    <a href="https://fileguard.cc/a47bc76175">Torrent</a>
    <a href="https://filecrypt.cc/Container/AFCF405291.html">Mirror</a>
  `;
  const protectedOnly = extractDownloadUrisFromHtml(
    protectedOnlyHtml,
    "https://www.skidrowcodex.net/cyberpunk-2077-v2-5-p2p/"
  );
  assert.deepEqual(protectedOnly.directUris, [
    "https://www.skidrowcodex.net/cyberpunk-2077-v2-5-p2p/",
  ]);
  assert.equal(protectedOnly.hasProtectedLinks, true);
});

test("postMatchesGame matches by Steam AppID or normalized title", () => {
  const post = {
    id: 1,
    date: "2026-10-24T02:53:56",
    link: "https://www.skidrowcodex.net/cyberpunk-2077-v2-5-p2p/",
    title: { rendered: "Cyberpunk 2077 v2.5-P2P" },
    content: {
      rendered:
        '<a href="https://store.steampowered.com/app/1091500">Steam</a>',
    },
  };

  assert.equal(
    postMatchesGame(post, "Cyberpunk 2077", "1091500", "steam"),
    true
  );
  assert.equal(
    postMatchesGame(post, "Cyberpunk 2077", undefined, undefined),
    true
  );
  assert.equal(postMatchesGame(post, "Elden Ring", "1245620", "steam"), false);
});
