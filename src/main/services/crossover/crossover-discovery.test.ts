import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  matchesLibraryGameTitle,
  normalizeBottleMatchTitle,
} from "./discovery/crossover-discovery-shared.js";

describe("crossover-discovery-shared title matching", () => {
  it("matches Marvel Wolverine DODI Repack with Marvel's Wolverine", () => {
    assert.equal(
      normalizeBottleMatchTitle("Marvel Wolverine DODI Repack"),
      "marvel wolverine"
    );
    assert.equal(
      normalizeBottleMatchTitle("Marvel's Wolverine"),
      "marvel wolverine"
    );
    assert.equal(
      matchesLibraryGameTitle(
        "Marvel Wolverine DODI Repack",
        "Marvel's Wolverine"
      ),
      true
    );
  });

  it("does not match unrelated titles", () => {
    assert.equal(
      matchesLibraryGameTitle(
        "Marvel Wolverine DODI Repack",
        "Marvel's Spider-Man 2"
      ),
      false
    );
  });
});
