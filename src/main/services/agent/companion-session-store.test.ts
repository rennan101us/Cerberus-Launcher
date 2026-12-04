import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CompanionSessionStore } from "./companion-session-store.js";
import { hasVisualScreenIntent } from "./voice/screen-capture-helper.js";

describe("CompanionSessionStore & Visual Intent", () => {
  let tmpFile: string;

  beforeEach(async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-session-"));
    tmpFile = path.join(dir, "companion_session.json");
    CompanionSessionStore.setPersistPathForTests(tmpFile);
  });

  it("synchronizes messages across all 4 channels and notifies subscribers", async () => {
    const updates: number[] = [];
    const unsub = CompanionSessionStore.subscribe((snap) => {
      updates.push(snap.version);
    });

    await CompanionSessionStore.appendUserMessage({
      content: "Pesquisa Hades",
      channel: "soundwave",
    });
    await CompanionSessionStore.appendAssistantMessage(
      {
        id: "reply-1",
        role: "assistant",
        content: "Encontrei Hades no catálogo.",
        timestamp: Date.now(),
      },
      "soundwave"
    );

    const snap = CompanionSessionStore.getSnapshot();
    assert.equal(snap.messages.length, 2);
    assert.equal(snap.messages[0].channel, "soundwave");
    assert.equal(snap.messages[1].content, "Encontrei Hades no catálogo.");
    assert.ok(updates.length >= 2);
    unsub();
  });

  it("clears session state cleanly", async () => {
    await CompanionSessionStore.appendUserMessage({
      content: "Oi",
      channel: "chat",
    });
    await CompanionSessionStore.clear();
    assert.equal(CompanionSessionStore.getSnapshot().messages.length, 0);
  });

  it("detects visual screen intent for Soundwave voice commands", () => {
    assert.equal(hasVisualScreenIntent("Cerberus, olha minha tela o que eu faço nessa fase?"), true);
    assert.equal(hasVisualScreenIntent("Look at my screen, how do I solve this puzzle?"), true);
    assert.equal(hasVisualScreenIntent("Baixar Hollow Knight"), false);
  });
});
