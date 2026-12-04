import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Download } from "@types";

const magnet = "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567";
const direct = "https://gofile.io/d/local-fixture";

async function loadDownloadAdapter(t: TestContext) {
  const dir = await mkdtemp(path.join(tmpdir(), "cerberus-agent-source-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = path.join(dir, "adapter.mjs");
  const mocks: Record<string, string> = {
    "../tasks/cancel-agent-download": "export const trackAgentDownload = () => {}; export const cancelTrackedAgentDownload = async () => true;",
    "@shared": `
      export const Downloader = { Torrent: 1, Gofile: 2, RealDebrid: 0 };
      export const filterDownloadableRepacks = (value, multipart) => {
        globalThis.agentSourceFixture.multipartEnabled = multipart;
        return value;
      };
      export const getRepackUriParts = (repack, uri) => repack.uriGroups?.find((group) => group[0] === uri);
      export const getDownloadersForUri = uri => uri.startsWith("https://gofile.io/") ? [2] : [];
      export const parseBytes = () => null;
    `,
    "@main/level": `
      export const db = { get: async () => undefined };
      export const downloadSourcesSublevel = { values: () => ({ all: async () => [{ id: "configured" }] }) };
      export const downloadsSublevel = { get: async () => globalThis.agentSourceFixture.receipt };
      export const gamesSublevel = { get: async () => undefined, put: async () => {} };
      export const levelKeys = { game: (shop, id) => shop + ":" + id };
    `,
    "@main/services/download/multipart-hoster-feature": "export const isMultipartHosterDownloadsEnabled = async () => true;",
    "@main/services/nxnative/nx-compatibility-service": "export const NxCompatibilityService = {};",
    "@main/services/mac-native/mac-native-catalogue-service": "export const MacNativeCatalogueService = {};",
    "@main/helpers/download-game-helper": "export const getMultipartDownloadParts = async (_uri, parts) => parts;",
    "@main/events/helpers/get-downloads-path": 'export const getDownloadsPath = async () => "/test-configured-downloads";',
    "@main/services/download-orchestrator": `
      export const DownloadOrchestrator = {
        validateDownloadOrMarkPending: async () => {},
        startPreparedDownload: async (download) => {
          const fixture = globalThis.agentSourceFixture;
          fixture.submitted = download;
          if (fixture.persist) fixture.receipt = { ...download, status: "paused", queued: true };
          return { ok: true };
        },
      };
    `,
    "@main/services/hydra-api": `
      export const HydraApi = {
        post: async () => ({
          edges: [
            { objectId: "wrong", shop: "steam", title: "Among Us VR" },
            { objectId: "exact", shop: "steam", title: "Among Us" }
          ]
        }),
        get: async (route, params) => {
          globalThis.agentSourceFixture.catalogue = { route, params };
          return globalThis.agentSourceFixture.repacks;
        },
      };
    `,
    "@main/services/logger": "export const logger = { warn() {} };",
    "@main/services/window-manager": `
      export const WindowManager = {
        focusMainWindowAndNavigate: (route) => globalThis.agentSourceFixture.routes.push(route),
      };
    `,
  };

  const fixture = {
    persist: false,
    multipartEnabled: false,
    receipt: undefined as Download | undefined,
    submitted: undefined as Download | undefined,
    catalogue: undefined as { route: string; params: { downloadSourceIds: string[] } } | undefined,
    routes: [] as string[],
    repacks: [
      { title: "Among Us soundtrack", downloadSourceName: "Excluded", uris: [magnet], fileSize: null },
      { title: "Among Us supported", downloadSourceName: "Configured", uris: ["cerberus://not-a-source", magnet], fileSize: null },
      { title: "Among Us direct", downloadSourceName: "Configured", uris: [direct], uriGroups: [[direct, "https://gofile.io/d/part-2"]], fileSize: "240 MB" },
    ],
  };
  const testGlobal = globalThis as typeof globalThis & { agentSourceFixture?: typeof fixture };
  testGlobal.agentSourceFixture = fixture;
  t.after(() => { delete testGlobal.agentSourceFixture; });

  await build({
    entryPoints: [fileURLToPath(new URL("./agent-download-sources.ts", import.meta.url))],
    bundle: true, outfile: output, platform: "node", format: "esm",
    plugins: [{
      name: "source-fixtures",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path: imported }) =>
          Object.hasOwn(mocks, imported) ? { path: imported, namespace: "fixture" } : undefined);
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path: imported }) => ({
          contents: mocks[imported],
        }));
      },
    }],
  });
  return { adapter: await import(pathToFileURL(output).href) as typeof import("./agent-download-sources"), fixture };
}

test("uses the catalogue identity for the exact title and offers only supported URIs returned by it", async (t) => {
  const { adapter, fixture } = await loadDownloadAdapter(t);
  const { game, candidates } = await adapter.queryCatalogueDownloadSources("among us", false, (title) => title.includes("soundtrack"));
  assert.equal(game?.objectId, "exact");
  assert.equal(fixture.catalogue?.route, "/games/steam/exact/download-sources");
  assert.deepEqual(fixture.catalogue?.params.downloadSourceIds, ["configured"]);
  assert.deepEqual(candidates.map(({ uri, downloader }) => [uri, downloader]), [[magnet, 1], [direct, 2]]);
  assert.equal(candidates[0].fileSize, null);
  assert.equal(candidates[1].fileSize, "240 MB");
  assert.equal(fixture.multipartEnabled, true);
  assert.deepEqual(candidates[1].parts, [direct, "https://gofile.io/d/part-2"]);
});

test("reports success and opens Downloads only after observing a matching recorded queue entry", async (t) => {
  const { adapter, fixture } = await loadDownloadAdapter(t);
  const { candidates } = await adapter.queryCatalogueDownloadSources("Among Us", true, () => false);
  const source = candidates.find(({ uri }) => uri === direct)!;
  assert.equal((await adapter.queueCatalogueDownload(source)).state, "failed");
  assert.deepEqual(fixture.routes, []);
  fixture.persist = true;
  assert.equal((await adapter.queueCatalogueDownload(source)).state, "queued");
  assert.deepEqual(fixture.routes, ["/downloads"]);
  assert.equal(fixture.submitted?.downloadPath, "/test-configured-downloads");
  assert.equal(fixture.submitted?.uri, direct);
  assert.deepEqual(fixture.submitted?.parts, [direct, "https://gofile.io/d/part-2"]);
  assert.equal(fixture.submitted?.automaticallyExtract, true);
});
