import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Game, MacCompatibilityReport } from "../../../types/index.ts";
import {
  buildPresetFromReport,
  resolveAutoMacOSPreset,
} from "./macos-auto-preset.ts";

const mockGame = (overrides: Partial<Game> = {}): Game =>
  ({
    id: "steam:12345",
    objectId: "12345",
    shop: "steam",
    title: "Cyberpunk 2077",
    ...overrides,
  }) as Game;

const mockReport: MacCompatibilityReport = {
  gameTitle: "Cyberpunk 2077",
  steamAppId: "12345",
  overallRating: "VERY_GOOD",
  crossoverReportCount: 12,
  totalReportCount: 18,
  chipsets: [],
  recommendedSettings: {
    graphicsBackend: "d3dmetal",
    syncMode: "msync",
    rosettaAvx: true,
    notes: [],
  },
  sources: {
    macgamingdb: {
      id: "macgamingdb",
      name: "MacGamingDB",
      url: "https://macgamingdb.app",
      found: true,
    },
    codeweavers: {
      id: "codeweavers",
      name: "CodeWeavers",
      url: "https://codeweavers.com",
      found: true,
    },
    applegamingwiki: {
      id: "applegamingwiki",
      name: "AppleGamingWiki",
      url: "https://applegamingwiki.com",
      found: true,
    },
  },
  comments: [],
  updatedAt: Date.now(),
};

describe("macos-auto-preset (3 compatibility sources)", () => {
  it("builds optimal preset from aggregated 3-source report", () => {
    const preset = buildPresetFromReport(mockReport);
    assert.equal(preset.graphicsBackend, "d3dmetal");
    assert.equal(preset.syncMode, "msync");
    assert.equal(preset.rosettaAvx, true);
    assert.equal(preset.dlssToMetalFx, true);
    assert.equal(preset.highResolutionMode, false);
    assert.equal(preset.frameGeneration, "off");
    assert.equal(preset.gameMode, true);
    assert.equal(preset.autoPresetApplied, true);
  });

  it("respects explicit user override and skips network fetch", async () => {
    let fetched = false;
    const game = mockGame({
      macOSCompatibility: {
        graphicsBackend: "dxmt",
        syncMode: "esync",
      },
    });

    const result = await resolveAutoMacOSPreset(game, {
      fetchReport: async () => {
        fetched = true;
        return mockReport;
      },
    });

    assert.equal(fetched, false);
    assert.equal(result?.graphicsBackend, "dxmt");
    assert.equal(result?.syncMode, "esync");
  });

  it("fetches from 3 sources and persists preset on first launch", async () => {
    let persisted = false;
    const game = mockGame();

    const result = await resolveAutoMacOSPreset(game, {
      fetchReport: async () => mockReport,
      persistOptions: async () => {
        persisted = true;
      },
    });

    assert.equal(persisted, true);
    assert.equal(result?.graphicsBackend, "d3dmetal");
    assert.equal(result?.autoPresetApplied, true);
  });

  it("falls back safely when offline / null report", async () => {
    const game = mockGame();
    const result = await resolveAutoMacOSPreset(game, {
      fetchReport: async () => null,
    });
    assert.equal(result, undefined);
  });
});
