import assert from "node:assert/strict";
import test from "node:test";
import type { DownloadSource } from "@types";
import {
  clearLocalJsonRepackCache,
  matchLocalJsonSourcesForGame,
} from "./local-json-repack-matcher.js";

test("matchLocalJsonSourcesForGame matches titles across user JSON sources locally", async () => {
  clearLocalJsonRepackCache();

  const sources: DownloadSource[] = [
    {
      id: "cerberus_src_rutracker",
      name: "RuTracker",
      url: "https://example.test/rutracker.json",
      status: "MATCHED" as DownloadSource["status"],
      downloadCount: 2,
      fingerprint: "fp-rt",
      isEnabled: true,
      sourceKind: "hydra",
      createdAt: new Date().toISOString(),
    },
    {
      id: "cerberus_src_disabled",
      name: "Disabled Source",
      url: "https://example.test/disabled.json",
      status: "MATCHED" as DownloadSource["status"],
      downloadCount: 1,
      isEnabled: false,
      sourceKind: "hydra",
      createdAt: new Date().toISOString(),
    },
  ];

  const fetchCalls: string[] = [];
  const repacks = await matchLocalJsonSourcesForGame(
    sources,
    "Elden Ring",
    async (input) => {
      fetchCalls.push(String(input));
      return new Response(
        JSON.stringify({
          name: "RuTracker",
          downloads: [
            {
              title: "ELDEN RING: Shadow of the Erdtree Edition v1.16",
              uris: ["magnet:?xt=urn:btih:elden123"],
              fileSize: "68.5 GB",
              uploadDate: "2026-01-10T00:00:00.000Z",
            },
            {
              title: "Hollow Knight",
              uris: ["magnet:?xt=urn:btih:hk123"],
              fileSize: "9 GB",
              uploadDate: "2026-01-01T00:00:00.000Z",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
  );

  assert.equal(fetchCalls.length, 1);
  assert.equal(repacks.length, 1);
  assert.equal(repacks[0].downloadSourceName, "RuTracker");
  assert.equal(repacks[0].downloadSourceId, "cerberus_src_rutracker");
  assert.equal(repacks[0].uris[0], "magnet:?xt=urn:btih:elden123");
});
