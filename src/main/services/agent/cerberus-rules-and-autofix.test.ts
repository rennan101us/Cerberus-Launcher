import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { buildSystemPrompt } from "./persona.ts";
import { PRIMARY_WALKTHROUGH_DOMAINS } from "./tools/walkthrough-search.ts";
import {
  isAllowedYouTubeUrl,
  detectYouTubeMediaCategory,
} from "./tools/youtube-search.ts";
import {
  PRIMARY_COMPATIBILITY_SOURCES,
  formatHardwareForPrompt,
} from "./tools/compatibility-rag.ts";
import { selectRelevantPlaybooks } from "./skills/playbook-loader.ts";
import {
  evaluateAgentPolicy,
  backupFileBeforeAutoFix,
} from "./harness/policy-engine.ts";
import { DownloadProgressMilestoneTracker } from "./tasks/download-progress-notifier.ts";

test("persona enforces pt-BR / en-GB lock and soundwave vs chat channel format", () => {
  const ptChat = buildSystemPrompt("pt-BR", undefined, undefined, "chat");
  assert.match(ptChat, /TRAVA DE IDIOMA ATIVA: Português do Brasil/);
  assert.match(ptChat, /MODO DE CANAL: CHAT/);

  const enSoundwave = buildSystemPrompt("en-GB", undefined, undefined, "soundwave");
  assert.match(enSoundwave, /CURRENT LANGUAGE LOCK: British English/);
  assert.match(enSoundwave, /CHANNEL MODE: SOUNDWAVE/);
});

test("walkthrough primary sources are strictly IGN and Polygon", () => {
  assert.deepEqual([...PRIMARY_WALKTHROUGH_DOMAINS], ["ign.com", "polygon.com"]);
});

test("youtube guardrail allows only YouTube URLs and defaults to game category", () => {
  assert.equal(isAllowedYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), true);
  assert.equal(isAllowedYouTubeUrl("https://youtu.be/dQw4w9WgXcQ"), true);
  assert.equal(isAllowedYouTubeUrl("https://vimeo.com/123456"), false);
  assert.equal(isAllowedYouTubeUrl("https://www.twitch.tv/videos/123"), false);

  assert.equal(detectYouTubeMediaCategory("/video elden ring boss"), "game");
  assert.equal(detectYouTubeMediaCategory("trailer gta 6"), "game");
  assert.equal(detectYouTubeMediaCategory("/search-show iron maiden live"), "show");
  assert.equal(detectYouTubeMediaCategory("/search-movie dune 2"), "movie");
  assert.equal(detectYouTubeMediaCategory("/search-tv-show fallout"), "tv-show");
});

test("compatibility RAG includes all 5 required sources and formats hardware snapshot", () => {
  const ids = PRIMARY_COMPATIBILITY_SOURCES.map((s) => s.id);
  assert.deepEqual(ids, ["steam", "epic", "codeweavers", "applegamingwiki", "macgamingdb"]);

  const formatted = formatHardwareForPrompt({
    osPlatform: "darwin",
    osVersion: "macOS 15.2",
    ramGb: 16,
    cpuModel: "Apple M3 Pro",
    cpuCores: 12,
    gpuModel: "Apple M3 Pro",
    gpuCores: 18,
  });
  assert.match(formatted, /macOS 15\.2/);
  assert.match(formatted, /16 GB/);
  assert.match(formatted, /12 cores/);
  assert.match(formatted, /18 GPU cores/);
});

test("playbook loader activates compatibility, youtube media, and auto-fix playbooks", () => {
  assert.match(selectRelevantPlaybooks("/compatibilidade Cyberpunk 2077"), /PLAYBOOK COMPATIBILIDADE/);
  assert.match(selectRelevantPlaybooks("/search-movie Matrix"), /PLAYBOOK VÍDEOS 100% YOUTUBE/);
  assert.match(selectRelevantPlaybooks("/reparar erro de instalação"), /PLAYBOOK AUTO-FIX/);
});

test("policy engine respects balanced vs autonomous modes and protects destructive actions", async () => {
  assert.equal(evaluateAgentPolicy("read", "balanced").requiresConfirmation, false);
  assert.equal(evaluateAgentPolicy("mutating_action", "balanced").requiresConfirmation, true);
  assert.equal(evaluateAgentPolicy("mutating_action", "autonomous").requiresConfirmation, false);
  assert.equal(evaluateAgentPolicy("destructive", "autonomous").requiresConfirmation, true);

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-autofix-"));
  const cfgPath = path.join(tmpDir, "settings.ini");
  await fs.writeFile(cfgPath, "Resolution=1920x1080\n", "utf8");
  const bakPath = await backupFileBeforeAutoFix(cfgPath);
  const bakContent = await fs.readFile(bakPath, "utf8");
  assert.equal(bakContent, "Resolution=1920x1080\n");
  await fs.rm(tmpDir, { recursive: true, force: true });
});

test("download progress tracker notifies every 20% with 15s anti-spam and never skips 100%", () => {
  const tracker = new DownloadProgressMilestoneTracker();
  const t0 = 1_000_000;

  assert.equal(
    tracker.evaluate({ taskId: "d1", gameTitle: "Hades II", kind: "download", percent: 15, language: "pt-BR", voiceEnabled: true, now: t0 }),
    null
  );

  const m20 = tracker.evaluate({ taskId: "d1", gameTitle: "Hades II", kind: "download", percent: 22, language: "pt-BR", voiceEnabled: true, now: t0 + 1000 });
  assert.equal(m20?.milestonePercent, 20);
  assert.equal(m20?.shouldSpeak, true);

  // Within 15s anti-spam window -> skips 40%
  const m40Skipped = tracker.evaluate({ taskId: "d1", gameTitle: "Hades II", kind: "download", percent: 45, language: "pt-BR", voiceEnabled: true, now: t0 + 5000 });
  assert.equal(m40Skipped, null);

  // After 15s -> emits 60%
  const m60 = tracker.evaluate({ taskId: "d1", gameTitle: "Hades II", kind: "download", percent: 61, language: "pt-BR", voiceEnabled: false, now: t0 + 20_000 });
  assert.equal(m60?.milestonePercent, 60);
  assert.equal(m60?.shouldSpeak, false);

  // 100% is never skipped even inside anti-spam window
  const m100 = tracker.evaluate({ taskId: "d1", gameTitle: "Hades II", kind: "download", percent: 100, language: "en-GB", voiceEnabled: true, now: t0 + 22_000 });
  assert.equal(m100?.milestonePercent, 100);
  assert.match(m100?.chatMessage ?? "", /complete \(100%\)/);
});
