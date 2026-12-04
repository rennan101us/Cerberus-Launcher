import test from "node:test";
import assert from "node:assert/strict";
import {
  parseYoutubeTracks,
  readYoutubeInitialData,
} from "./youtube-search-parser.ts";

test("current YouTube search cards expose title, channel, duration and preserve order", () => {
  const card = {
    lockupViewModel: {
      contentId: "abcdefghijk",
      contentType: "LOCKUP_CONTENT_TYPE_VIDEO",
      contentImage: {
        overlays: [{ thumbnailBadgeViewModel: { text: "4:27" } }],
      },
      metadata: {
        lockupMetadataViewModel: {
          title: { content: "Artist - Song" },
          metadata: {
            contentMetadataViewModel: {
              metadataRows: [
                {
                  metadataParts: [
                    {
                      avatarStack: {
                        avatarStackViewModel: {
                          text: { content: "Artist - Topic" },
                        },
                      },
                    },
                  ],
                },
              ],
            },
          },
        },
      },
    },
  };
  const result = parseYoutubeTracks({ contents: [card, card] });
  assert.equal(result.length, 1);
  assert.equal(result[0].title, "Artist - Song");
  assert.equal(result[0].artist, "Artist");
  assert.equal(result[0].durationSec, 267);
});

test("legacy search cards remain supported", () => {
  const result = parseYoutubeTracks({
    videoRenderer: {
      videoId: "abcdefghijk",
      title: { runs: [{ text: "Song" }] },
      ownerText: { runs: [{ text: "Artist" }] },
      lengthText: { simpleText: "1:02:03" },
    },
  });
  assert.equal(result[0].durationSec, 3723);
});

test("initial data extraction handles braces and escaped quotes inside strings", () => {
  const data = { text: 'A } brace and " quote', nested: { value: 2 } };
  assert.deepEqual(
    readYoutubeInitialData(
      `<script>var ytInitialData = ${JSON.stringify(data)};other();</script>`
    ),
    data
  );
  assert.throws(
    () => readYoutubeInitialData("<html>consent</html>"),
    /não expôs/
  );
  assert.throws(
    () => readYoutubeInitialData('var ytInitialData = {"unfinished":['),
    /incompleta/
  );
});
