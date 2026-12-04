import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { CerberusSoundwaveAnnouncement } from "@types";
import { GamingCompanionObserver } from "./gaming-companion-observer.js";
import { CompanionSessionStore } from "../companion-session-store.js";
import { CompanionStateEngine } from "../brain/companion-state-engine.js";
import { SemanticMemoryStore } from "../brain/semantic-memory-store.js";

describe("Phase 5: GamingCompanionObserver & Achievement Toast Bubble", () => {
  beforeEach(async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-gaming-obs-"));
    CompanionSessionStore.setPersistPathForTests(path.join(dir, "session.json"));
    CompanionStateEngine.setStatePathForTests(path.join(dir, "state.json"));
    SemanticMemoryStore.setStorePathForTests(path.join(dir, "memory.json"));
  });

  it("tracks active game and emits high-priority achievement toast + saves shared memory", async () => {
    const emitted: CerberusSoundwaveAnnouncement[] = [];
    GamingCompanionObserver.setBubbleEmitterForTests((a) => emitted.push(a));

    GamingCompanionObserver.onActiveGameChanged("Hollow Knight");
    assert.equal(CompanionSessionStore.getSnapshot().activeGameTitle, "Hollow Knight");

    const ann = await GamingCompanionObserver.onAchievementUnlocked({
      gameTitle: "Hollow Knight",
      achievementTitle: "Embrace the Void",
      isPlatinum: true,
      language: "pt-BR",
    });

    assert.equal(ann.kind, "achievement");
    assert.equal(ann.priority, 9);
    assert.equal(emitted.length, 1);
    assert.match(ann.description || "", /Platina/);

    const mems = await SemanticMemoryStore.searchMemories("Embrace the Void Hollow Knight");
    assert.equal(mems.length, 1);
    assert.equal(mems[0].category, "shared_gaming");

    GamingCompanionObserver.setBubbleEmitterForTests(null);
  });
});
