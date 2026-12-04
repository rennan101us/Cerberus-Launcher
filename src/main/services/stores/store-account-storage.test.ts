import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

async function loadStorageClass(t: TestContext) {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "store-acct-test-"));
  t.after(() => fsp.rm(root, { recursive: true, force: true }));

  const bundlePath = path.join(root, "store-account-storage.mjs");
  await build({
    entryPoints: ["src/main/services/stores/store-account-storage.ts"],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: bundlePath,
    plugins: [
      {
        name: "stub-electron",
        setup(b) {
          b.onResolve({ filter: /^electron$/ }, () => ({
            path: "electron",
            namespace: "stub",
          }));
          b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
            contents: `export const app = { getPath: () => ${JSON.stringify(root)} }; export const safeStorage = { isEncryptionAvailable: () => false, encryptString: (s) => Buffer.from(s), decryptString: (buf) => buf.toString() };`,
            loader: "js",
          }));
        },
      },
    ],
  });

  const mod = await import(`${pathToFileURL(bundlePath).href}?t=${Date.now()}`);
  return { root, StoreAccountStorage: mod.StoreAccountStorage };
}

test("StoreAccountStorage persists and reloads Steam & Epic accounts with encryption", async (t) => {
  const { root, StoreAccountStorage } = await loadStorageClass(t);
  const filePath = path.join(root, "accounts.json");

  const mockSafeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (plain: string) =>
      Buffer.from(`ENC:${Buffer.from(plain, "utf8").toString("base64")}`),
    decryptString: (buf: Buffer) => {
      const str = buf.toString("utf8");
      assert.ok(str.startsWith("ENC:"));
      return Buffer.from(str.slice(4), "base64").toString("utf8");
    },
  };

  const storage = new StoreAccountStorage(filePath, mockSafeStorage);
  assert.deepEqual(storage.load(), {});

  storage.setSteam({
    steamId64: "76561198000000001",
    accountName: "player1",
    displayName: "Player One",
    avatarUrl: "https://example.com/a.jpg",
    refreshToken: "tok_steam_123",
    lastSyncAt: "2026-11-20T00:00:00.000Z",
    syncedGamesCount: 42,
  });

  storage.setEpic({
    accountId: "abc123epic",
    displayName: "EpicPlayer",
    lastSyncAt: "2026-11-20T01:00:00.000Z",
    syncedGamesCount: 15,
  });

  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  assert.equal(raw.encrypted, true);
  assert.ok(!raw.payload.includes("tok_steam_123"));

  const reloaded = new StoreAccountStorage(filePath, mockSafeStorage);
  assert.equal(reloaded.getSteam()?.displayName, "Player One");
  assert.equal(reloaded.getSteam()?.refreshToken, "tok_steam_123");
  assert.equal(reloaded.getEpic()?.accountId, "abc123epic");

  reloaded.setXbox({
    gamertag: "MasterChief",
    lastSyncAt: "2026-11-20T02:00:00.000Z",
    syncedGamesCount: 100,
  });
  reloaded.setLuna({
    accountName: "LunaPrimeGamer",
    lastSyncAt: "2026-11-20T03:00:00.000Z",
    syncedGamesCount: 25,
  });
  reloaded.setCloudStreamQuality("960p60");

  assert.equal(reloaded.getXbox()?.gamertag, "MasterChief");
  assert.equal(reloaded.getLuna()?.accountName, "LunaPrimeGamer");
  assert.equal(reloaded.getCloudStreamQuality(), "960p60");

  reloaded.setSteam(null);
  assert.equal(reloaded.getSteam(), null);
  assert.equal(reloaded.getEpic()?.displayName, "EpicPlayer");
});

test("StoreAccountStorage falls back cleanly when encryption is unavailable", async (t) => {
  const { root, StoreAccountStorage } = await loadStorageClass(t);
  const filePath = path.join(root, "plain-accounts.json");

  const noCrypto = {
    isEncryptionAvailable: () => false,
    encryptString: () => Buffer.alloc(0),
    decryptString: () => "",
  };

  const storage = new StoreAccountStorage(filePath, noCrypto);
  storage.setEpic({
    accountId: "epic999",
    displayName: "PlainUser",
    lastSyncAt: null,
    syncedGamesCount: 3,
  });

  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  assert.equal(raw.encrypted, false);
  assert.equal(storage.getEpic()?.displayName, "PlainUser");

  // Region and quality defaults and mutations
  assert.equal(storage.getCloudStreamRegion(), "auto");
  storage.setCloudStreamRegion("eastus");
  assert.equal(storage.getCloudStreamRegion(), "eastus");
  assert.equal(storage.getCloudStreamQuality(), "1080p60");
  storage.setCloudStreamQuality("720p60");
  assert.equal(storage.getCloudStreamQuality(), "720p60");
});

test("StoreAccountStorage supports multiple accounts per provider", async (t) => {
  const { root, StoreAccountStorage } = await loadStorageClass(t);
  const filePath = path.join(root, "multi-accounts.json");
  const storage = new StoreAccountStorage(filePath, null);

  // Add 2 Steam accounts
  storage.addSteamAccount({
    steamId64: "11111",
    accountName: "user1",
    displayName: "User One",
    avatarUrl: "https://example.com/1.png",
    refreshToken: "tok1",
    lastSyncAt: null,
    syncedGamesCount: 10,
  });
  storage.addSteamAccount({
    steamId64: "22222",
    accountName: "user2",
    displayName: "User Two",
    avatarUrl: "https://example.com/2.png",
    refreshToken: "tok2",
    lastSyncAt: null,
    syncedGamesCount: 20,
  });

  const steamAccounts = storage.getSteamAccounts();
  assert.equal(steamAccounts.length, 2);
  assert.equal(steamAccounts[0].steamId64, "22222"); // latest added becomes primary
  assert.equal(storage.getSteam()?.steamId64, "22222");

  // Remove first account
  storage.removeSteamAccount("22222");
  const remaining = storage.getSteamAccounts();
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].steamId64, "11111");
  assert.equal(storage.getSteam()?.steamId64, "11111");

  // Multi Xbox accounts
  storage.addXboxAccount({
    gamertag: "Chief1",
    avatarUrl: "https://example.com/xbox1.png",
    lastSyncAt: null,
    syncedGamesCount: 50,
    partition: "persist:xbox_account_1",
  });
  storage.addXboxAccount({
    gamertag: "Chief2",
    avatarUrl: "https://example.com/xbox2.png",
    lastSyncAt: null,
    syncedGamesCount: 80,
    partition: "persist:xbox_account_2",
  });
  assert.equal(storage.getXboxAccounts().length, 2);
  assert.equal(storage.getXbox()?.gamertag, "Chief2"); // Chief2 is first
  assert.equal(storage.getXbox()?.partition, "persist:xbox_account_2");

  // Switch primary to Chief1
  storage.setPrimaryXboxAccount("Chief1");
  assert.equal(storage.getXbox()?.gamertag, "Chief1");
  assert.equal(storage.getXbox()?.partition, "persist:xbox_account_1");

  storage.removeXboxAccount("Chief1");
  assert.equal(storage.getXboxAccounts().length, 1);
  assert.equal(storage.getXbox()?.gamertag, "Chief2");
});
