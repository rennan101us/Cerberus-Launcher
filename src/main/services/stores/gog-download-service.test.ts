import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { sanitizeGogFolderName } from "./gog-download-types.js";
import { streamGogFile } from "./gog-stream-helper.js";

test("sanitizeGogFolderName cleans prohibited path characters", () => {
  const result = sanitizeGogFolderName(
    'The Witcher 3: Wild Hunt <GOTY> / "Special"',
    "12345"
  );
  assert.equal(result, "The Witcher 3 Wild Hunt GOTY Special_12345");
});

test("sanitizeGogFolderName handles empty or whitespace titles", () => {
  const result = sanitizeGogFolderName("   ", "999");
  assert.equal(result, "GogGame_999");
});

test("sanitizeGogFolderName preserves normal alphanumeric and accented titles", () => {
  const result = sanitizeGogFolderName("Cyberpunk 2077 - Edição Especial", "456");
  assert.equal(result, "Cyberpunk 2077 - Edição Especial_456");
});

test("GOG resumes only when HTTP proves the requested byte offset", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-gog-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const dest = path.join(dir, "part.bin");
  const bytes = Buffer.from("abcdefghijkl");
  let acceptsRanges = true;
  let receivedRange: string | undefined;
  const server = http.createServer((request, response) => {
    receivedRange = request.headers.range;
    if (acceptsRanges && receivedRange === "bytes=4-") {
      response.writeHead(206, { "Content-Range": "bytes 4-11/12" });
      response.end(bytes.subarray(4));
    } else {
      response.end(bytes);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const { port } = server.address() as { port: number };

  for (acceptsRanges of [true, false]) {
    await fs.writeFile(dest, bytes.subarray(0, 4));
    const downloaded = await streamGogFile(
      `http://127.0.0.1:${port}`,
      dest,
      new AbortController().signal,
      () => {},
      4
    );
    assert.equal(receivedRange, "bytes=4-");
    assert.equal(downloaded, bytes.length);
    assert.deepEqual(await fs.readFile(dest), bytes);
  }
});

test("GOG preserves complete files on pause, resumes after reload and cancels before a new transfer", async (t) => {
  const { build } = await import("esbuild");
  const { fileURLToPath, pathToFileURL } = await import("node:url");
  const { setTimeout: delay } = await import("node:timers/promises");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "cerberus-gog-run-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const records = new Map<string, import("@types").Download>();
  const events: Array<{ channel: string; progress?: { status: string } }> = [];
  const requests: Array<[string | undefined, string | undefined]> = [];
  const file1 = Buffer.from("firstpart");
  const file2 = Buffer.from("the-second-part");
  let holdSecond = true;
  const server = http.createServer((request, response) => {
    requests.push([request.url, request.headers.range]);
    if (request.url === "/setup.exe") {
      response.end(file1);
      return;
    }
    const offset = Number(/bytes=(\d+)-/.exec(request.headers.range ?? "")?.[1] ?? 0);
    if (offset > 0) {
      response.writeHead(206, { "Content-Range": `bytes ${offset}-${file2.length-1}/${file2.length}` });
    } else {
      response.writeHead(200);
    }
    if (holdSecond) response.write(file2.subarray(offset, offset + 4));
    else response.end(file2.subarray(offset));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const windowsInstallers = [{
    id: "windows", name: "Windows", os: "windows", totalSize: file1.length + file2.length,
    files: [
      { name: "setup.exe", downlink: `${baseUrl}/setup.exe`, size: file1.length },
      { name: "setup.bin", downlink: `${baseUrl}/setup.bin`, size: file2.length },
    ],
  }];
  Object.assign(globalThis, { __gogDownloadFixture: { records, events, windowsInstallers, dir } });
  t.after(() => Reflect.deleteProperty(globalThis, "__gogDownloadFixture"));

  const fixture = "globalThis.__gogDownloadFixture";
  const stubs: Record<string, string> = {
    "@main/level": `const {records} = ${fixture};
      export const downloadsSublevel = {
        get: async (key) => structuredClone(records.get(key)),
        put: async (key, record) => records.set(key, structuredClone(record)),
        del: async (key) => records.delete(key),
      };
      export const gamesSublevel = { get: async () => ({ title: "Game" }) };
      export const levelKeys = { game: (shop, id) => shop + ":" + id };`,
    "@main/events/helpers/get-downloads-path": `export const getDownloadsPath = async () => ${fixture}.dir;`,
    "@main/services/logger": "export const logger = {error() {}};",
    "@main/services/window-manager": `export const WindowManager = {
      sendToAppWindows: (channel, progress) => ${fixture}.events.push({channel, progress}),
      sendDownloadsUpdated() {},
    };`,
    "@main/services/notifications/local-notifications": "export const LocalNotificationManager = { createNotification: async () => {} };",
    "../crossover/crossover-detector": `export const DEFAULT_BOTTLE_NAME = "Test";
      export const CrossOverDetector = { getBottlesDirectory: async () => ${fixture}.dir };`,
    "@shared": "export const Downloader = { Gog: 22 };",
    "../download-orchestrator": "export const DownloadOrchestrator = { continueQueueAfterGogTransfer: async () => {} };",
    "./gog-product-resolver": `export const GogProductResolver = {
      getProductDownloads: async () => ({ macInstallers: [], windowsInstallers: ${fixture}.windowsInstallers }),
      resolveDownlink: async (url) => url,
    };`,
  };
  const source = fileURLToPath(new URL("./gog-download-service.ts", import.meta.url));
  const output = path.join(dir, "service.cjs");
  await build({
    entryPoints: [source],
    bundle: true,
    platform: "node",
    outfile: output,
    plugins: [{
      name: "gog-test-fixtures",
      setup(pluginBuild) {
        pluginBuild.onResolve({ filter: /.*/ }, (args) =>
          Object.hasOwn(stubs, args.path) ? { path: args.path, namespace: "stub" } : undefined);
        pluginBuild.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
          contents: stubs[path], loader: "js",
        }));
      },
    }],
  });
  const { GogDownloadService: first } = await import(pathToFileURL(output).href);
  const target = path.join(dir, "Game_42");
  const secondPath = path.join(target, "setup.bin");
  const sizeOfSecond = async () => (await fs.stat(secondPath).catch(() => null))?.size ?? 0;
  const waitUntil = async (ready: () => boolean | Promise<boolean>) => {
    for (let attempt = 0; attempt < 120; attempt++) {
      if (await ready()) return;
      await delay(10);
    }
    assert.fail("GOG test condition did not become true");
  };
  const params = { gameId: "42", title: "Game", installBaseDir: dir };
  const key = "gog:42";
  assert.equal((await first.startDownload(params)).ok, true);
  await waitUntil(async () => await sizeOfSecond() === 4);
  await first.pauseDownload(records.get(key)!);
  assert.equal(records.get(key)?.status, "paused");
  assert.deepEqual(records.get(key)?.files?.map((file) => [file.bytesDownloaded, file.completed]), [[file1.length, true], [4, false]]);
  assert.deepEqual(await fs.readFile(path.join(target, "setup.exe")), file1);

  const restarted = path.join(dir, "restarted.cjs");
  await fs.copyFile(output, restarted);
  const { GogDownloadService: second } = await import(pathToFileURL(restarted).href);
  const active = { ...records.get(key)!, status: "paused" as const, queued: true };
  records.set(key, active);
  await second.resumeDownload(active);
  await waitUntil(async () => await sizeOfSecond() === 8);
  const cancelled = second.cancelDownload("42", true, active.timestamp);
  holdSecond = false;
  const retried = second.startDownload(params);
  assert.equal(await cancelled, true);
  assert.equal((await retried).ok, true);
  await waitUntil(() => records.get(key)?.status === "complete");
  assert.deepEqual(await fs.readFile(secondPath), file2);
  assert.deepEqual(requests, [
    ["/setup.exe", undefined], ["/setup.bin", undefined],
    ["/setup.bin", "bytes=4-"],
    ["/setup.exe", undefined], ["/setup.bin", undefined],
  ]);
  assert.equal(events.filter(({ channel, progress }) =>
    channel === "on-store-download-progress" && progress?.status === "completed").length, 1);
});
