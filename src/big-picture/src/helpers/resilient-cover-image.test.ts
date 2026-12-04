import { describe, it } from "node:test";
import assert from "node:assert/strict";
// @ts-ignore ts-node ESM loader requires explicit .ts extension
import { buildResilientCoverCandidates } from "./resilient-cover-image.ts";

describe("buildResilientCoverCandidates", () => {
  it("prioritizes vertical Steam library covers and falls back to header.jpg", () => {
    const urls = buildResilientCoverCandidates(
      {
        shop: "steam",
        objectId: "1245620",
        coverImageUrl: "https://example.com/custom-cover.jpg",
        libraryImageUrl: "https://example.com/header.jpg",
      },
      "vertical"
    );

    assert.equal(
      urls[0],
      "https://example.com/custom-cover.jpg"
    );
    assert.equal(
      urls[1],
      "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/library_600x900_2x.jpg"
    );
    assert.ok(
      urls.includes(
        "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/header.jpg"
      )
    );
  });

  it("prioritizes landscape covers in horizontal mode without duplicates", () => {
    const urls = buildResilientCoverCandidates(
      {
        shop: "steam",
        objectId: "1091500",
        libraryImageUrl:
          "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/header.jpg",
        coverImageUrl:
          "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/library_600x900_2x.jpg",
      },
      "horizontal"
    );

    assert.equal(
      urls[0],
      "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/header.jpg"
    );
    assert.equal(new Set(urls).size, urls.length);
  });
});
