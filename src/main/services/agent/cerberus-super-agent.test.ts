import { test } from "node:test";
import assert from "node:assert/strict";
import { DatanodesApi } from "../hosters/datanodes.js";
import { CerberusYouTubeAdBlocker } from "../pip/youtube-adblock.js";
import { PipWindowService } from "../pip/pip-window-service.js";
import { SecondBrainManager } from "./brain/second-brain-manager.js";
import { CerberusTaskOrchestrator } from "./tasks/cerberus-task-orchestrator.js";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

test("DatanodesApi extracts file code and filename correctly", () => {
  const result = DatanodesApi.extractFileCode("https://datanodes.to/8vt8gmlpbocu/Cuphead_v1.3.4.rar");
  assert.notEqual(result, null);
  assert.equal(result?.code, "8vt8gmlpbocu");
  assert.equal(result?.fileName, "Cuphead_v1.3.4.rar");

  const invalid = DatanodesApi.extractFileCode("https://datanodes.to/download");
  assert.equal(invalid, null);
});

test("CerberusYouTubeAdBlocker detects ad and telemetry URLs", () => {
  assert.equal(
    CerberusYouTubeAdBlocker.isAdRequestUrl("https://pagead2.googlesyndication.com/pagead/js/ads.js"),
    true
  );
  assert.equal(
    CerberusYouTubeAdBlocker.isAdRequestUrl("https://www.youtube.com/api/stats/ads?v=xyz"),
    true
  );
  assert.equal(
    CerberusYouTubeAdBlocker.isAdRequestUrl("https://www.youtube.com/get_midroll_info?video_id=xyz"),
    true
  );
  assert.equal(
    CerberusYouTubeAdBlocker.isAdRequestUrl("https://www.youtube.com/embed/dQw4w9WgXcQ"),
    false
  );
});

test("PipWindowService generates shell HTML with drag bar and anti-error 153 referrer policy", () => {
  const html = PipWindowService.buildPipShellHtml("dQw4w9WgXcQ", "Cuphead Boss Walkthrough");
  assert.ok(html.includes("-webkit-app-region: drag"), "Must have draggable app region");
  assert.ok(html.includes("referrerpolicy=\"strict-origin-when-cross-origin\""), "Must have cross-origin referrer policy");
  assert.ok(html.includes("https://www.youtube.com/embed/dQw4w9WgXcQ"), "Must embed video ID");
  assert.ok(html.includes("Cuphead Boss Walkthrough"), "Must contain video title");
});

test("SecondBrainManager extracts autobiographical player facts and persists them", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-brain-test-"));
  SecondBrainManager.setBrainDirForTests(tempDir);

  const fact1 = await SecondBrainManager.extractAndSavePlayerFacts("Eu prefiro a versão de Switch 2 para jogar");
  assert.notEqual(fact1, null);
  assert.ok(fact1?.includes("Switch 2"));

  const fact2 = await SecondBrainManager.extractAndSavePlayerFacts("Sempre prefiro FitGirl Repacks");
  assert.notEqual(fact2, null);
  assert.ok(fact2?.includes("FitGirl"));

  const profileMem = await SecondBrainManager.getPlayerProfileMemory();
  assert.ok(profileMem.includes("Switch 2"));
  assert.ok(profileMem.includes("FitGirl"));

  await fs.rm(tempDir, { recursive: true, force: true });
});

test("CerberusTaskOrchestrator creates and tracks multi-step autonomous tasks", () => {
  const task = CerberusTaskOrchestrator.createDownloadAndInstallTask({
    gameTitle: "Cuphead",
    platform: "Windows",
    sourceName: "FitGirl Repacks",
    autoInstall: true,
  });

  assert.ok(task.id.startsWith("task-"));
  assert.equal(task.gameTitle, "Cuphead");
  assert.equal(task.steps.length, 4);
  assert.equal(task.steps[0].status, "done");
  assert.equal(task.steps[1].status, "in_progress");

  CerberusTaskOrchestrator.markTaskStepCompleted(task.id, 1);
  assert.equal(task.steps[1].status, "done");
  assert.equal(task.steps[2].status, "in_progress");

  const summary = CerberusTaskOrchestrator.formatTasksSummary();
  assert.ok(summary.includes("Cuphead"));
});
