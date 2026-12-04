import assert from "node:assert/strict";
import test from "node:test";
import type { DownloadSource } from "@types";
import {
  buildDirectDownloadSource,
  syncDirectDownloadSource,
} from "./direct-json-source-sync.js";

function jsonResponse(body: unknown, status = 200, etag?: string): Response {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (etag) headers.ETag = etag;
  return new Response(JSON.stringify(body), { status, headers });
}

test("buildDirectDownloadSource parses standard JSON source without HydraApi", async () => {
  const source = await buildDirectDownloadSource(
    "https://example.test/sources/fitgirl.json",
    {
      fetchImpl: async () =>
        jsonResponse(
          {
            name: "FitGirl Repacks",
            downloads: [
              { title: "Game A", uris: ["magnet:?xt=urn:btih:1"] },
              { title: "Game B", uris: ["magnet:?xt=urn:btih:2"] },
            ],
          },
          200,
          '"etag-123"'
        ),
    }
  );

  assert.equal(source.name, "FitGirl Repacks");
  assert.equal(source.downloadCount, 2);
  assert.equal(source.status, "MATCHED");
  assert.equal(source.isEnabled, true);
  assert.equal(source.sourceKind, "hydra");
  assert.ok(source.id.startsWith("cerberus_src_"));
  assert.ok(source.fingerprint && source.fingerprint.length === 64);
});

test("syncDirectDownloadSource preserves existing id, isEnabled and updates downloadCount", async () => {
  const existing: DownloadSource = {
    id: "legacy-hydra-uuid-1234",
    name: "Minha Fonte Salva",
    url: "https://example.test/sources/custom.json",
    status: "matched" as DownloadSource["status"],
    downloadCount: 10,
    fingerprint: "original-hydra-fingerprint",
    isRemote: true,
    sourceKind: "hydra",
    isEnabled: false,
    createdAt: "2026-01-01T00:00:00.000Z",
  };

  const updated = await syncDirectDownloadSource(existing, async () =>
    jsonResponse({
      name: "Remote Name",
      downloads: [{ title: "1" }, { title: "2" }, { title: "3" }],
    })
  );

  assert.equal(updated.id, "legacy-hydra-uuid-1234");
  assert.equal(updated.name, "Minha Fonte Salva");
  assert.equal(updated.isEnabled, false);
  assert.equal(updated.downloadCount, 3);
  assert.equal(updated.fingerprint, "original-hydra-fingerprint");
  assert.equal(updated.status, "MATCHED");
  assert.equal(updated.createdAt, "2026-01-01T00:00:00.000Z");
});

test("buildDirectDownloadSource rejects non-JSON or missing downloads array", async () => {
  await assert.rejects(
    () =>
      buildDirectDownloadSource("https://example.test/invalid.json", {
        fetchImpl: async () => jsonResponse({ name: "Broken" }),
      }),
    /missing downloads array/i
  );
});
