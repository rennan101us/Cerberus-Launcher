import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { GameRepack } from "@types";
import {
  extractReleaseVersion,
  parseVersionSegments,
  sortUserRepacks,
} from "./repack-sorting";

const makeRepack = (overrides: Partial<GameRepack>): GameRepack => ({
  id: overrides.id ?? "repack-1",
  title: overrides.title ?? "Game Title",
  uris: overrides.uris ?? ["magnet:?xt=urn:btih:123"],
  unavailableUris: overrides.unavailableUris ?? [],
  fileSize: overrides.fileSize ?? "10 GB",
  uploadDate: overrides.uploadDate ?? "2025-01-01T00:00:00.000Z",
  downloadSourceId: overrides.downloadSourceId ?? "src-1",
  downloadSourceName: overrides.downloadSourceName ?? "FitGirl",
  createdAt: overrides.createdAt ?? "2025-01-01T00:00:00.000Z",
  ...overrides,
});

describe("repack-sorting", () => {
  it("extracts version strings and parses numeric segments", () => {
    assert.equal(extractReleaseVersion("Cyberpunk 2077 v2.12.1 + DLC"), "v2.12.1");
    assert.deepEqual(parseVersionSegments("v2.12.1"), [2, 12, 1]);
    assert.equal(extractReleaseVersion("Elden Ring Build 14567"), "Build 14567");
    assert.deepEqual(parseVersionSegments("Build 14567"), [14567]);
    assert.equal(extractReleaseVersion("Game Without Version"), null);
  });

  it("sorts by highest numeric version first (v1.12.0 before v1.2.0)", () => {
    const olderHighVersion = makeRepack({
      id: "v1.12",
      title: "Hades II v1.12.0",
      uploadDate: "2025-02-01T00:00:00.000Z",
    });
    const newerLowVersion = makeRepack({
      id: "v1.2",
      title: "Hades II v1.2.0",
      uploadDate: "2026-01-01T00:00:00.000Z",
    });

    const sorted = sortUserRepacks([newerLowVersion, olderHighVersion]);
    assert.deepEqual(
      sorted.map((r) => r.id),
      ["v1.12", "v1.2"]
    );
  });

  it("breaks version ties by latest uploadDate", () => {
    const olderSameVersion = makeRepack({
      id: "old",
      title: "Hollow Knight v1.5.78",
      uploadDate: "2025-03-10T00:00:00.000Z",
    });
    const newerSameVersion = makeRepack({
      id: "new",
      title: "Hollow Knight v1.5.78",
      uploadDate: "2026-05-20T00:00:00.000Z",
    });

    const sorted = sortUserRepacks([olderSameVersion, newerSameVersion]);
    assert.deepEqual(
      sorted.map((r) => r.id),
      ["new", "old"]
    );
  });

  it("places versioned repacks before unversioned and sorts unversioned by latest date", () => {
    const noVerOld = makeRepack({
      id: "nover-old",
      title: "Game Repack A",
      uploadDate: "2025-01-10T00:00:00.000Z",
    });
    const noVerNew = makeRepack({
      id: "nover-new",
      title: "Game Repack B",
      uploadDate: "2026-08-15T00:00:00.000Z",
    });
    const versioned = makeRepack({
      id: "ver",
      title: "Game Repack v1.0.1",
      uploadDate: "2024-06-01T00:00:00.000Z",
    });

    const sorted = sortUserRepacks([noVerOld, noVerNew, versioned]);
    assert.deepEqual(
      sorted.map((r) => r.id),
      ["ver", "nover-new", "nover-old"]
    );
  });
});
