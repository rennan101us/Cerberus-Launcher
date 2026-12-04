import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

async function loadAdapter(t: TestContext) {
  const dir = await mkdtemp(path.join(tmpdir(), "cerberus-agent-install-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = path.join(dir, "adapter.mjs");
  const fixture = {
    timestamp: 123,
    folderName: "game.zip",
    extracted: false,
    installerCalls: 0,
    extractionCalls: 0,
    installerResult: "started",
    abortOnExtract: undefined as AbortController | undefined,
  };
  const testGlobal = globalThis as typeof globalThis & { agentInstallFixture?: typeof fixture };
  testGlobal.agentInstallFixture = fixture;
  t.after(() => { delete testGlobal.agentInstallFixture; });

  const mocks: Record<string, string> = {
    "@main/level": `
      export const downloadsSublevel = {
        get: async () => {
          const fixture = globalThis.agentInstallFixture;
          return { shop: "steam", objectId: "123", downloader: 1, status: "complete", progress: 1,
            timestamp: fixture.timestamp, folderName: fixture.extracted ? "game" : fixture.folderName };
        }
      };
      export const gamesSublevel = {};
      export const levelKeys = {};
    `,
    "./agent-library-games": `
      export const findLibraryGameMatches = async () => [{ id: "steam:123", title: "Test Game" }];
      export const isLibraryGamePlayable = async () => false;
    `,
    "@main/events/library/extract-game-download": `
      export const extractGameDownloadForGame = async (shop, objectId, waitForResult) => {
        if (shop !== "steam" || objectId !== "123" || !waitForResult) throw new Error("invalid extraction");
        const fixture = globalThis.agentInstallFixture;
        fixture.extractionCalls++;
        fixture.extracted = true;
        fixture.abortOnExtract?.abort();
        return true;
      };
    `,
    "@main/events/library/open-game-installer": `
      export const openGameInstallerForGame = async (shop, objectId) => {
        if (shop !== "steam" || objectId !== "123") throw new Error("invalid game");
        const fixture = globalThis.agentInstallFixture;
        fixture.installerCalls++;
        return fixture.installerResult;
      };
    `,
    "@main/services/logger": "export const logger = { warn() {} };",
  };

  await build({
    entryPoints: [fileURLToPath(new URL("./agent-game-install.ts", import.meta.url))],
    bundle: true,
    outfile: output,
    platform: "node",
    format: "esm",
    plugins: [{
      name: "installer-fixtures",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path: imported }) =>
          Object.hasOwn(mocks, imported) ? { path: imported, namespace: "fixture" } : undefined);
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path: imported }) => ({
          contents: mocks[imported],
        }));
      },
    }],
  });

  return {
    adapter: await import(pathToFileURL(output).href) as typeof import("./agent-game-install"),
    fixture,
  };
}

test("recognizes both voice and text installation commands while separating approval", async (t) => {
  const { adapter } = await loadAdapter(t);
  assert.equal(adapter.parseAgentInstallIntent("Cerberus, instale o jogo que você baixou."), "");
  assert.equal(adapter.parseAgentInstallIntent("Pode instalar o jogo Control para mim?"), "Control");
  assert.equal(adapter.parseAgentInstallIntent("/install Control"), "Control");
  assert.equal(adapter.parseAgentInstallIntent("baixe e instale Control"), null);
  assert.equal(adapter.parseAgentInstallConfirmation("Sim, pode instalar!"), "approve");
  assert.equal(adapter.parseAgentInstallConfirmation("não, obrigado"), "decline");
  assert.equal(adapter.parseAgentInstallConfirmation("Sim, mas prefiro outro jogo"), null);
});

test("binds the offer to the package and launches only after extraction", async (t) => {
  const { adapter, fixture } = await loadAdapter(t);
  const offer = await adapter.prepareAgentInstall("Test Game", false);
  assert.ok(offer.pending);
  assert.deepEqual(offer.card?.data.actionPayload, { installId: offer.pending.id });
  assert.match(offer.message, /extrair/);
  assert.deepEqual([fixture.extractionCalls, fixture.installerCalls], [0, 0]);

  const result = await adapter.executeAgentInstall(offer.pending, false);
  assert.equal(result.ok, true);
  assert.match(result.message, /Abri o instalador/);
  assert.deepEqual([fixture.extractionCalls, fixture.installerCalls], [1, 1]);
});

test("rejects a replaced download and an approval cancelled during extraction", async (t) => {
  const { adapter, fixture } = await loadAdapter(t);
  const { pending } = await adapter.prepareAgentInstall("Test Game", false);
  assert.ok(pending);
  fixture.timestamp++;
  assert.equal((await adapter.executeAgentInstall(pending, false)).ok, false);
  assert.deepEqual([fixture.extractionCalls, fixture.installerCalls], [0, 0]);

  fixture.timestamp = pending.downloadTimestamp;
  fixture.abortOnExtract = new AbortController();
  const result = await adapter.executeAgentInstall(pending, false, fixture.abortOnExtract.signal);
  assert.equal(result.ok, false);
  assert.match(result.message, /cancelada/);
  assert.deepEqual([fixture.extractionCalls, fixture.installerCalls], [1, 0]);
});

test("opening a download directory alone is not reported as installation", async (t) => {
  const { adapter, fixture } = await loadAdapter(t);
  fixture.folderName = "game";
  fixture.installerResult = "revealed";
  const { pending } = await adapter.prepareAgentInstall("Test Game", false);
  assert.ok(pending);
  const result = await adapter.executeAgentInstall(pending, false);
  assert.equal(result.ok, false);
  assert.match(result.message, /Não encontrei um instalador/);
});
