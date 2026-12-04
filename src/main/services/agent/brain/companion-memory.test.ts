import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CompanionStateEngine } from "./companion-state-engine.js";
import { SemanticMemoryStore } from "./semantic-memory-store.js";

describe("Phase 4: CompanionStateEngine & SemanticMemoryStore v2", () => {
  beforeEach(async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-brain-v2-"));
    CompanionStateEngine.setStatePathForTests(path.join(dir, "state.json"));
    SemanticMemoryStore.setStorePathForTests(path.join(dir, "memory.json"));
  });

  it("tracks mood, affinity, and flirt guidance controlled by the app", async () => {
    const before = await CompanionStateEngine.getState();
    const afterFlirt = await CompanionStateEngine.applyTurnUpdate({
      userText: "Você é maravilhosa, Cerberus, adoro conversar com você",
    });
    assert.ok(afterFlirt.affinity > before.affinity);
    assert.equal(afterFlirt.totalTurns, 1);

    const promptBlock = await CompanionStateEngine.buildStatePromptBlock();
    assert.match(promptBlock, /ESTADO EMOCIONAL DA CERBERUS/);
  });

  it("deduplicates similar memories by reinforcing referenceCount and retrieves semantically", async () => {
    const first = await SemanticMemoryStore.addMemory(
      "O jogador prefere jogar Hollow Knight com controle Xbox no macOS",
      "about_player",
      4
    );
    assert.equal(first.reinforced, false);
    assert.equal(first.entry.referenceCount, 1);

    const dup = await SemanticMemoryStore.addMemory(
      "O jogador prefere jogar Hollow Knight com controle Xbox no macOS",
      "about_player",
      4
    );
    assert.equal(dup.reinforced, true);
    assert.equal(dup.entry.referenceCount, 2);

    const hits = await SemanticMemoryStore.searchMemories("controle Xbox Hollow Knight");
    assert.equal(hits.length, 1);
    assert.match(hits[0].text, /Hollow Knight/);
  });

  it("stores and deletes memories and photoboard impressions cleanly", async () => {
    const { entry } = await SemanticMemoryStore.addMemory("Gosta de RPGs góticos", "about_player");
    const photo = await SemanticMemoryStore.addPhotoboardEntry("Chefe Malenia na fase 2", "Elden Ring");
    assert.equal(photo.gameTitle, "Elden Ring");
    assert.equal((await SemanticMemoryStore.listPhotoboard()).length, 1);

    const deleted = await SemanticMemoryStore.deleteMemory(entry.id);
    assert.equal(deleted, true);
    assert.equal((await SemanticMemoryStore.listMemories()).length, 0);
  });
});
