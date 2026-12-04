import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CerberusToolsEngine } from "./cerberus-tools-engine.js";

describe("CerberusToolsEngine", () => {
  it("getLibraryInventory retorna resumo estruturado com mocks", async () => {
    CerberusToolsEngine.setMockSublevels({
      gamesSublevel: {
        iterator: () => ({
          all: async () => [
            ["game1", { title: "Elden Ring", shop: "steam", executablePath: "/path/to/elden.exe" } as any],
            ["game2", { title: "Zelda TOTK", shop: "custom" } as any],
          ],
        }),
      },
      downloadsSublevel: {
        iterator: () => ({
          all: async () => [["game2", { status: "active", progress: 0.45 }]],
        }),
      },
    });

    const inventory = await CerberusToolsEngine.getLibraryInventory();
    assert.equal(inventory.installedGames.length, 1);
    assert.equal(inventory.installedGames[0].title, "Elden Ring");
    assert.equal(inventory.downloadingGames.length, 1);
    assert.equal(inventory.downloadingGames[0].progress, 45);
    assert.ok(inventory.summaryText.includes("Elden Ring"));
    assert.ok(inventory.summaryText.includes("Zelda TOTK (45%)"));

    CerberusToolsEngine.setMockSublevels(undefined);
  });

  it("optimizeCrossOverConfig seleciona d3dmetal para jogos DX12 pesados", async () => {
    const elden = await CerberusToolsEngine.optimizeCrossOverConfig("Elden Ring");
    assert.equal(elden.graphicsBackend, "d3dmetal");
    assert.equal(elden.syncMode, "msync");
    assert.equal(elden.card.type, "crossover-config");

    const hollow = await CerberusToolsEngine.optimizeCrossOverConfig("Hollow Knight");
    assert.equal(hollow.graphicsBackend, "dxvk");
  });

  it("prepareSwitchPort gera cards para Mac, iOS e Android", async () => {
    const macPort = await CerberusToolsEngine.prepareSwitchPort("Metroid Dread", "macApp");
    assert.ok(macPort.title.includes("macOS Apple Silicon"));
    assert.equal(macPort.data?.actionPayload?.targetPlatform, "macApp");

    const iosPort = await CerberusToolsEngine.prepareSwitchPort("Metroid Dread", "ios");
    assert.ok(iosPort.title.includes("iOS / iPadOS"));

    const androidPort = await CerberusToolsEngine.prepareSwitchPort("Metroid Dread", "android");
    assert.ok(androidPort.title.includes("Android"));
  });

  it("configureControls gera presets para Gamepad e Teclado", async () => {
    const gp = await CerberusToolsEngine.configureControls("Mario Odyssey", "gamepad");
    assert.equal(gp.type, "controller-preset");
    assert.ok(gp.data?.description?.includes("Xbox/Switch"));

    const kb = await CerberusToolsEngine.configureControls("Mario Odyssey", "keyboard");
    assert.ok(kb.data?.description?.includes("WASD"));
  });

  it("requestGameUninstall gera card de desinstalação segura", async () => {
    const un = await CerberusToolsEngine.requestGameUninstall("Cyberpunk 2077");
    assert.equal(un.type, "game-action");
    assert.equal(un.data?.actionName, "uninstall_game");
  });
});
