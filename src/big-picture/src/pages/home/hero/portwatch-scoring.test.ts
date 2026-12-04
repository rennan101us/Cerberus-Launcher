import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computePortWatchRace,
  getEffortProjectUrl,
  isPrivateBuild,
  scorePortWatchEffort,
} from "./portwatch-scoring.js";

describe("portwatch-scoring", () => {
  it("scores playable efforts above 50% and computes leader", () => {
    const race = computePortWatchRace({
      efforts: [
        {
          id: "belobug",
          name: "Belobug",
          repo: "Belobug/VIctory-Belobug-AMD",
          gta: {
            loads: 1,
            boots: 1,
            menu: 1,
            world: 1,
            playable: 1,
            story: 0.5,
            render: 0.85,
            fps: 4,
            stability: 0.7,
          },
        },
        {
          id: "priv-build",
          name: "Private Lab",
          private: true,
          gta: { loads: 1, boots: 1, menu: 0.5 },
        },
      ],
    });

    assert.equal(race.leader?.effort.id, "belobug");
    assert.ok(race.overallScore > 50 && race.overallScore < 100);
    assert.equal(race.topProjects.length, 2);
    assert.equal(isPrivateBuild(race.topProjects[1].effort), true);
    assert.equal(
      getEffortProjectUrl("belobug"),
      "https://portwatch-vi.xyz/#effort-belobug"
    );
  });

  it("ignores nuked efforts", () => {
    const race = computePortWatchRace({
      efforts: [
        { id: "nuked-one", name: "Nuked", nuked: true, gta: { playable: 1 } },
      ],
    });
    assert.equal(race.topProjects.length, 0);
    assert.equal(race.overallScore, 0);
  });

  it("scores groundwork when exe does not load yet", () => {
    const res = scorePortWatchEffort({
      id: "gw",
      name: "GW",
      groundwork: { loader: 1, shaders: 0.5, graphics: 0.5, proven: 0 },
    });
    assert.equal(res.reached, "groundwork");
    assert.equal(res.score, 5);
  });
});
