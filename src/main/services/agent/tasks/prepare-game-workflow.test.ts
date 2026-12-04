import assert from "node:assert/strict";
import { test } from "node:test";
import { CerberusAgentDispatcher } from "../agent-dispatcher.js";
import { matchGameTitles, parsePrepareGameIntent } from "./prepare-game-intent.js";
import { isActivePreparation, preparationView, type PrepareGameTask } from "./prepare-game-task.js";

test("recognises the local preparation command in both languages", () => {
  assert.equal(parsePrepareGameIntent("Cerberus, deixa o jogo Hades II pronto pra jogar no meu Mac."), "Hades II");
  assert.equal(parsePrepareGameIntent("Cerberus, get Hades ready to play on my Mac!"), "Hades");
  assert.equal(parsePrepareGameIntent("/prepare Hades?"), "Hades?");
  assert.equal(parsePrepareGameIntent("/preparar"), "");
  assert.equal(parsePrepareGameIntent("/prepararjogo"), null);
  assert.equal(parsePrepareGameIntent("Me ensina a jogar Hades?"), null);
});

test("preserves ambiguity between eligible editions and prefers an exact title", () => {
  const candidates = [
    { id: "a", title: "Grís" }, { id: "b", title: "GRIS" },
    { id: "c", title: "Gris: Collector's Edition" },
  ];
  assert.deepEqual(matchGameTitles(candidates, "gris").map(({ id }) => id), ["a", "b"]);
  assert.deepEqual(matchGameTitles(candidates, "collector").map(({ id }) => id), ["c"]);
});

test("returns local command usage without requiring a configured model", async () => {
  const dispatcher = new CerberusAgentDispatcher({ language: "en-GB" });
  const response = await dispatcher.sendMessage({ message: "/prepare" });
  assert.equal(response.content, "Enter /prepare followed by the game title.");
});

test("retains pending preparation through restart and strips private fields from view", () => {
  const task: PrepareGameTask = {
    id: "task", title: "Hades", state: "waiting_for_game_exit", version: 1, revision: 4,
    updatedAt: 10, approvalId: "approval", gameKey: "mac_native:hades", downloadTimestamp: 42,
  };
  assert.equal(isActivePreparation(task), true);
  assert.equal(isActivePreparation({ ...task, state: "ready" }), false);
  const view = preparationView(task);
  assert.equal(view.id, task.id);
  assert.equal(view.revision, 4);
  assert.equal("gameKey" in view, false);
  assert.equal("downloadTimestamp" in view, false);
});

import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { TestContext } from "node:test";

async function loadWorkflow(t: TestContext) {
  const fixture = await mkdtemp(path.join(tmpdir(), "cerberus-prepare-"));
  t.after(() => rm(fixture, { recursive: true, force: true }));
  const outfile = path.join(fixture, "workflow.mjs");
  const stubs = {
    "@main/level": `
      function store() {
        const data = new Map();
        return { get: async id => data.get(id), put: async (id, value) => data.set(id, value),
          iterator: () => data.entries() };
      }
      export const agentTasksSublevel = store(), downloadsSublevel = store();
      export const levelKeys = { game: (shop, id) => shop + ":" + id };
    `,
    "../../download-orchestrator": "export const DownloadOrchestrator = {};",
    "../../game-running-state": `
      export const hasTrackedGamesRunning = () => !!globalThis.cerberusFixture.running;
      export const onTrackedGamesRunningChange = () => {};
    `,
    "../../logger": "export const logger = { warn() {}, error() {} };",
    "../../mac-native/mac-native-catalogue-service": `
      import { downloadsSublevel } from "@main/level";
      export const MacNativeCatalogueService = {
        searchLive: async title => [{ objectId: title, title }],
        resolveDownloadOptions: async () => ({ options: [{ id: globalThis.cerberusFixture.source, hoster: "Fixture" }] }),
        startDownload: async ({ objectId, agentPreparationId }) => {
          globalThis.cerberusFixture.starts++;
          await downloadsSublevel.put("mac_native:" + objectId, { status: "active", timestamp: 42, agentPreparationId });
          return { ok: true, timestamp: 42 };
        },
      };
    `,
    "../../window-manager": "export const WindowManager = { sendToAppWindows() {} };",
    "./prepare-game-launcher": `
      export const directMacSource = () => true;
      export const installedChoices = async () => [];
      export const sourceFingerprint = source => source.id;
      export const playPreparedGame = async () => {};
      export const verifyGame = async () => globalThis.cerberusFixture.valid;
      export const extractPortableGame = async () => {
        globalThis.cerberusFixture.extractions++;
        return "extracted";
      };
    `,
  };
  const entry = fileURLToPath(new URL("./prepare-game-workflow.ts", import.meta.url));
  await build({
    stdin: {
      contents: `export * from ${JSON.stringify(entry)}; export { downloadsSublevel, agentTasksSublevel } from "@main/level";`,
      resolveDir: path.dirname(entry),
    },
    outfile, bundle: true, platform: "node", format: "esm",
    plugins: [{
      name: "workflow-fixtures",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path: key }) =>
          Object.hasOwn(stubs, key) ? { path: key, namespace: "fixture" } : undefined);
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path: key }) => ({
          contents: stubs[key as keyof typeof stubs],
        }));
      },
    }],
  });
  const state = { running: true, starts: 0, extractions: 0, valid: true, source: "approved" };
  const testGlobal = globalThis as typeof globalThis & { cerberusFixture?: typeof state };
  testGlobal.cerberusFixture = state;
  t.after(() => { delete testGlobal.cerberusFixture; });

  return {
    state,
    workflow: await import(pathToFileURL(outfile).href) as typeof import("./prepare-game-workflow") &
      Pick<typeof import("@main/level"), "downloadsSublevel" | "agentTasksSublevel">,
  };
}

test("prepares once after concurrent approvals and waits until the running game exits", async (t) => {
  const { state, workflow } = await loadWorkflow(t);
  const task = await workflow.prepareGame("Fixture");
  assert.equal(task.state, "awaiting_confirmation");
  const approval = { type: "confirm", taskId: task.id, sourceId: "approved", approvalId: task.approvalId! } as const;
  await Promise.all([workflow.actOnPreparation(approval), workflow.actOnPreparation(approval)]);
  assert.equal(state.starts, 1);

  const row = await workflow.downloadsSublevel.get("mac_native:Fixture");
  await workflow.downloadsSublevel.put("mac_native:Fixture", { ...row!, status: "complete" });
  await workflow.restoreActivePreparations();
  assert.equal((await workflow.agentTasksSublevel.get(task.id))?.state, "waiting_for_game_exit");
  assert.equal(state.extractions, 0);

  state.running = false;
  await workflow.restoreActivePreparations();
  await workflow.actOnPreparation(approval);
  assert.equal(state.extractions, 1);
  assert.equal((await workflow.agentTasksSublevel.get(task.id))?.state, "ready");
});

test("requires a fresh approval if the source changes and rejects an unrelated download after restart", async (t) => {
  const { state, workflow } = await loadWorkflow(t);
  const task = await workflow.prepareGame("Fixture");
  const approval = { type: "confirm", taskId: task.id, sourceId: "approved", approvalId: task.approvalId! } as const;
  state.source = "changed";
  assert.equal((await workflow.actOnPreparation(approval)).reason, "source_changed");
  assert.equal(state.starts, 0);

  await workflow.agentTasksSublevel.put(task.id, { ...task, state: "enqueueing", ownsDownload: true });
  await workflow.downloadsSublevel.put("mac_native:Fixture", {
    timestamp: 42, status: "complete", agentPreparationId: "other",
  } as import("@types").Download);
  await workflow.restoreActivePreparations();
  assert.equal((await workflow.agentTasksSublevel.get(task.id))?.reason, "interrupted");
  assert.equal(state.extractions, 0);
});
