import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { DownloadSource } from "@types";
import {
  hasActivePcPortSource,
  resolveEffectiveHydraSources,
  syncMasterManifestWithDeps,
} from "./master-manifest-helpers.js";

describe("master-manifest-service", () => {
  it("syncs origins independently so a failing or Cloudflare-challenged origin does not break the rest", async () => {
    const manifestUrl = "https://worker.example/sources/master.json";
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === manifestUrl) {
        return new Response(
          JSON.stringify({
            schema: "cerberus-source-manifest/v1",
            name: "Cerberus Master",
            sources: [
              {
                name: "RuTracker",
                url: "https://wkeynhk.online/rt_ps.json",
                kind: "hydra",
              },
              {
                name: "FitGirl",
                url: "https://hydralinks.cloud/sources/fitgirl.json",
                kind: "hydra",
              },
              {
                name: "Offline Source",
                url: "https://down.example/offline.json",
                kind: "hydra",
              },
              {
                name: "Exclusive Repacks (PC-Port)",
                url: "https://game-repack.site/exclusive-repacks/",
                kind: "pc-port",
                adapter: "exclusive-repacks",
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url === "https://wkeynhk.online/rt_ps.json") {
        return new Response(
          JSON.stringify({
            name: "Rutracker Consoles",
            downloads: [
              {
                title: "Game A",
                uris: ["magnet:?xt=urn:btih:1111111111111111111111111111111111111111"],
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url === "https://hydralinks.cloud/sources/fitgirl.json") {
        return new Response(
          "<html><title>Just a moment...</title><script src='https://challenges.cloudflare.com'></script></html>",
          { status: 403 }
        );
      }
      return new Response("Internal Server Error", { status: 500 });
    };

    const masterDraft: DownloadSource = {
      id: "master_1",
      name: "Cerberus Master",
      url: manifestUrl,
      status: "PENDING_MATCHING" as DownloadSource["status"],
      downloadCount: 0,
      sourceKind: "master",
      isEnabled: true,
      createdAt: "2026-11-27T00:00:00.000Z",
    };

    const synced = await syncMasterManifestWithDeps(masterDraft, [], {
      fetchImpl: mockFetch,
      syncPcPort: async (src) => ({
        updatedSource: {
          ...src,
          status: "MATCHED" as DownloadSource["status"],
          downloadCount: 7,
        },
      }),
    });

    assert.equal(synced.status, "MATCHED");
    assert.equal(synced.downloadCount, 8);
    assert.equal(synced.needsVerification, true);
    assert.equal(synced.childSources?.length, 4);

    const byName = new Map(
      (synced.childSources ?? []).map((c) => [c.name, c])
    );
    assert.equal(byName.get("RuTracker")?.status, "matched");
    assert.equal(byName.get("FitGirl")?.status, "needs_verification");
    assert.equal(byName.get("Offline Source")?.status, "failed");
    assert.equal(byName.get("Exclusive Repacks (PC-Port)")?.status, "matched");
  });

  it("deduplicates individually added sources against Master Link and preserves origin names", () => {
    const individualFitGirl: DownloadSource = {
      id: "ind_fitgirl",
      name: "FitGirl",
      url: "https://hydralinks.cloud/sources/fitgirl.json",
      status: "MATCHED" as DownloadSource["status"],
      downloadCount: 7000,
      sourceKind: "hydra",
      isEnabled: true,
      createdAt: "2026-11-27T00:00:00.000Z",
    };

    const masterSource: DownloadSource = {
      id: "master_1",
      name: "Cerberus Master",
      url: "https://worker.example/sources/master.json",
      status: "MATCHED" as DownloadSource["status"],
      downloadCount: 8000,
      sourceKind: "master",
      isEnabled: true,
      createdAt: "2026-11-27T00:00:00.000Z",
      childSources: [
        {
          name: "FitGirl",
          url: "https://hydralinks.cloud/sources/fitgirl.json/",
          canonicalUrl: "https://hydralinks.cloud/sources/fitgirl.json",
          kind: "hydra",
          status: "matched",
          downloadCount: 7000,
        },
        {
          name: "RuTracker",
          url: "https://wkeynhk.online/rt_ps.json",
          canonicalUrl: "https://wkeynhk.online/rt_ps.json",
          kind: "hydra",
          status: "matched",
          downloadCount: 1000,
        },
        {
          name: "Exclusive Repacks (PC-Port)",
          url: "https://game-repack.site/exclusive-repacks/",
          canonicalUrl: "https://game-repack.site/exclusive-repacks",
          kind: "pc-port",
          adapter: "exclusive-repacks",
          status: "matched",
          downloadCount: 7,
        },
      ],
    };

    assert.equal(hasActivePcPortSource([individualFitGirl]), false);
    assert.equal(hasActivePcPortSource([masterSource]), true);

    const effective = resolveEffectiveHydraSources([
      individualFitGirl,
      masterSource,
    ]);
    assert.equal(effective.length, 2);
    assert.deepEqual(
      effective.map((s) => s.name),
      ["FitGirl", "RuTracker"]
    );
  });
});
