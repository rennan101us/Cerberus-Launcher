import test from "node:test";
import assert from "node:assert/strict";
import {
  PIP_HEADER_HEIGHT,
  PIP_PARTITION,
  PipWindowServiceLayer1,
} from "./pip-window-service-parts/pip-window-service-layer-1.js";

test("buildEmbedUrl builds youtube-nocookie embed URL", () => {
  const url = PipWindowServiceLayer1.buildEmbedUrl("dQw4w9WgXcQ");
  assert.match(url, /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
});

test("buildDirectWatchUrl builds direct youtube watch URL", () => {
  const url = PipWindowServiceLayer1.buildDirectWatchUrl("dQw4w9WgXcQ");
  assert.equal(url, "https://www.youtube.com/watch?v=dQw4w9WgXcQ&autoplay=1");
});

test("direct PiP playback resumes at the supplied timestamp", () => {
  const resumed = new URL(PipWindowServiceLayer1.buildDirectWatchUrl("dQw4w9WgXcQ", 42.75));
  assert.equal(resumed.searchParams.get("t"), "42s");
  const invalid = new URL(PipWindowServiceLayer1.buildDirectWatchUrl("dQw4w9WgXcQ", Infinity));
  assert.equal(invalid.searchParams.has("t"), false);
});

test("default PiP mode is direct watch to avoid YouTube embed errors", () => {
  assert.equal(PipWindowServiceLayer1.getDefaultMode(), "direct");
});

test("buildPipShellHtml renders permanent icon-only header with all 6 controls", () => {
  const html = PipWindowServiceLayer1.buildPipShellHtml("Test Video");
  assert.equal(PIP_PARTITION, "persist:cerberus-pip");
  assert.equal(PIP_HEADER_HEIGHT, 30);

  for (const id of [
    "btn-back",
    "btn-forward",
    "btn-reload",
    "btn-mode",
    "btn-lyrics",
    "btn-external",
    "btn-close",
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing button ${id}`);
  }

  // Ensure header buttons contain only SVG icons (no visible text labels)
  const headerMatch = /<div class="pip-header"[\s\S]*?<\/div>\s*<script>/.exec(html);
  assert.ok(headerMatch, "Missing .pip-header markup");
  const stripped = headerMatch[0]
    .replace(/<svg[\s\S]*?<\/svg>/g, "")
    .replace(/<[^>]+>/g, "")
    .trim();
  assert.equal(stripped, "", `Expected icon-only header with no text, got: "${stripped}"`);
});
