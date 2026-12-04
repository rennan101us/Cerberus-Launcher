import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build } from "esbuild";

test("Epic logout removes active credentials and keeps inactive account records disconnected", async (t) => {
  if (process.platform === "win32") return t.skip("uses a POSIX Legendary fixture");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-epic-logout-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const storesDir = path.join(dir, "stores");
  const legendaryDir = path.join(storesDir, "legendary");
  const userFile = path.join(legendaryDir, "user.json");
  const binary = path.join(dir, "legendary", "darwin", process.arch === "arm64" ? "arm64" : "x64", "legendary");
  await fs.mkdir(path.dirname(binary), { recursive: true });
  await fs.mkdir(legendaryDir, { recursive: true });
  await fs.writeFile(binary, `#!/bin/sh
if [ "$*" != "auth --delete" ]; then exit 21; fi
if [ -f "$LEGENDARY_CONFIG_PATH/force-failure" ]; then exit 42; fi
rm -f "$LEGENDARY_CONFIG_PATH/user.json"
`, { mode: 0o755 });

  const events: string[] = [];
  Object.assign(globalThis, { __epicLogoutFixture: { dir, events } });
  t.after(() => { Reflect.deleteProperty(globalThis, "__epicLogoutFixture"); });
  const fixture = "globalThis.__epicLogoutFixture";
  const stubs: Record<string, string> = {
    electron: `export const app = { isPackaged: false, getAppPath: () => ${fixture}.dir, getPath: () => ${fixture}.dir };
      export const safeStorage = null;
      export const session = {fromPartition: () => ({
        clearStorageData: async () => ${fixture}.events.push("browser"),
        clearAuthCache: async () => ${fixture}.events.push("auth-cache"),
      })};`,
    "@main/level": "export const gamesShopAssetsSublevel = {}; export const gamesSublevel = {}; export const levelKeys = {};",
    "@main/services/epic/auth-window": 'export const EPIC_STORE_SESSION_PARTITION = "test"; export const openEpicAuthWindow = () => {};',
    "@main/services/crossover": 'export const CrossOverDetector = {}; export const CrossOverDiscovery = {}; export const DEFAULT_BOTTLE_NAME = "test";',
    "@main/services/window-manager": `export const WindowManager = {sendToAppWindows: (name) => ${fixture}.events.push(name)};`,
    "@main/services/logger": "export const logger = { warn() {} };",
    "../social/epic-social-service": `export const EpicSocialService = {disconnect: async () => ${fixture}.events.push("social")};`,
  };

  const output = path.join(dir, "service.cjs");
  const restarted = path.join(dir, "service-restarted.cjs");
  await build({
    entryPoints: [fileURLToPath(new URL("./epic-store-service.ts", import.meta.url))],
    bundle: true,
    platform: "node",
    outfile: output,
    plugins: [{
      name: "epic-logout-fixture",
      setup(pluginBuild) {
        pluginBuild.onResolve({ filter: /.*/ }, (args) =>
          Object.hasOwn(stubs, args.path) ? { path: args.path, namespace: "stub" } : undefined);
        pluginBuild.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
          contents: stubs[path], loader: "js",
        }));
      },
    }],
  });
  await fs.copyFile(output, restarted);
  const { EpicStoreService: epic } = await import(pathToFileURL(output).href);
  const accountA = { accountId: "a", displayName: "Account A" };
  const accountB = { accountId: "b", displayName: "Account B" };
  const seed = async (accounts: Array<typeof accountA>) => {
    events.length = 0;
    await fs.writeFile(path.join(storesDir, "accounts.json"), JSON.stringify({ epicAccounts: accounts }));
    await fs.writeFile(userFile, JSON.stringify({
      account_id: "a", access_token: "fixture-token", expires_at: "2100-01-01T00:00:00Z",
    }));
  };

  await t.test("removing an inactive record leaves the live Legendary session intact", async () => {
    await seed([accountB, accountA]);
    assert.equal(epic.getAccount().accountId, "a");
    await epic.disconnect("b");
    assert.equal((await epic.getValidAccessToken())?.accountId, "a");
    assert.deepEqual(epic.getAccounts().map((entry: typeof accountA) => entry.accountId), ["a"]);
    assert.deepEqual(events, ["on-store-accounts-updated"]);
  });

  await t.test("removing the active account cannot reuse the remaining account's credentials", async () => {
    await seed([accountB, accountA]);
    await epic.disconnect("a");
    assert.equal(await epic.getValidAccessToken(), null);
    assert.equal(epic.getAccount().connected, false);
    assert.deepEqual(epic.getAccounts().map((entry: typeof accountA & { connected: boolean }) =>
      [entry.accountId, entry.connected]), [["b", false]]);
    assert.deepEqual(events, ["browser", "auth-cache", "social", "on-store-accounts-updated"]);
    const { EpicStoreService: reloaded } = await import(pathToFileURL(restarted).href);
    assert.equal(await reloaded.getValidAccessToken(), null);
    assert.equal(reloaded.getAccount().connected, false);
  });

  await t.test("a failed Legendary logout preserves the active record for a retry", async () => {
    await seed([accountA]);
    const failFlag = path.join(legendaryDir, "force-failure");
    await fs.writeFile(failFlag, "");
    await assert.rejects(epic.disconnect("a"), /could not disconnect/);
    assert.equal((await epic.getValidAccessToken())?.accountId, "a");
    assert.equal(epic.getAccount().accountId, "a");
    assert.ok(!events.includes("on-store-accounts-updated"));
    await fs.rm(failFlag);
    await epic.disconnect("a");
    assert.deepEqual(epic.getAccounts(), []);
    await assert.rejects(fs.stat(userFile), { code: "ENOENT" });
  });
});
