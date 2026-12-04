import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BloodWineRuntimeService } from "./bloodwine-runtime-service.ts";

describe("BloodWineRuntimeService", () => {
  it("switches between crossover and bloodwine_standalone runtime modes", () => {
    BloodWineRuntimeService.setRuntimeMode("bloodwine_standalone");
    assert.equal(
      BloodWineRuntimeService.getRuntimeMode(),
      "bloodwine_standalone"
    );

    BloodWineRuntimeService.setRuntimeMode("crossover");
    assert.equal(BloodWineRuntimeService.getRuntimeMode(), "crossover");
  });

  it("returns an error when installing GPTK from a non-existent DMG path", async () => {
    const res = await BloodWineRuntimeService.installGptkFromDmg(
      "/tmp/does-not-exist-gptk.dmg"
    );
    assert.equal(res.success, false);
    assert.equal(res.unmounted, false);
    assert.match(res.error ?? "", /Arquivo DMG não encontrado/);
  });
});
