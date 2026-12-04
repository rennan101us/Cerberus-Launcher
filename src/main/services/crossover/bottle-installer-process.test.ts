import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { EventEmitter, once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import type { CrossOverRunner as Runner } from "./crossover-runner";

const originalConfig = `[EnvironmentVariables]\n"WINEMSYNC" = "1"\n"WINED3DMETAL" = "1"\n`;
const fixture = Object.assign(new EventEmitter(), {
  bottles: "",
  children: [] as EventEmitter[],
  flushes: [] as string[],
  startError: null as Error | null,
});
const fixtureGlobal = globalThis as typeof globalThis & {
  cerberusBottleInstallerFixture?: typeof fixture;
};

let root: string;
let CrossOverRunner: typeof Runner;

before(async () => {
  root = await fs.mkdtemp(
    path.join(os.tmpdir(), "cerberus-bottle-installers-")
  );
  fixture.bottles = path.join(root, "bottles");
  fixtureGlobal.cerberusBottleInstallerFixture = fixture;
  const outfile = path.join(root, "crossover-runner.mjs");
  const stubs: Record<string, string> = {
    "@main/level": "export const db = {}, levelKeys = {};",
    "./crossover-detector": `
      export const DEFAULT_BOTTLE_NAME = "Head Bottle";
      export const CrossOverDetector = {
        findCrossOverApp: () => "/mock/Red Wine.app",
        getBottlesDirectory: async () => globalThis.cerberusBottleInstallerFixture.bottles,
        getBinaryPath: (name) => name === "wineserver" ? process.execPath : "/mock/wine",
      };`,
    "./crossover-provisioner":
      "export const CrossOverProvisioner = { resetRW: async () => {}, ensureBottle: async () => {} };",
    "../logger": "export const logger = { info() {}, warn() {} };",
    "../app-log-hub":
      "export const AppLogHub = { info() {}, step() {}, warn() {} };",
    "../controllers/controller-profile-service":
      "export const ControllerProfileService = {};",
    "../game-running-state":
      "export const hasTrackedGamesRunning = () => false;",
    "node:child_process": `
      import { EventEmitter } from "node:events";
      export function execFile(_command, _args, options, callback) {
        globalThis.cerberusBottleInstallerFixture.flushes.push(options.env.WINEPREFIX);
        callback(null, "");
      }
      export function spawn() {
        const fixture = globalThis.cerberusBottleInstallerFixture;
        const child = Object.assign(new EventEmitter(), { pid: fixture.startError ? undefined : 123 });
        fixture.children.push(child);
        queueMicrotask(() => {
          if (fixture.startError) {
            child.emit("error", fixture.startError);
            child.emit("close", null);
          } else {
            child.emit("spawn");
          }
        });
        return child;
      }`,
  };
  await build({
    entryPoints: [
      fileURLToPath(new URL("./crossover-runner.ts", import.meta.url)),
    ],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    plugins: [
      {
        name: "red-wine-installer-fixture",
        setup(plugin) {
          plugin.onResolve({ filter: /.*/ }, ({ path: requested }) => {
            const key = requested.replace(/\.js$/, "");
            return Object.hasOwn(stubs, key)
              ? { path: key, namespace: "fixture" }
              : null;
          });
          plugin.onLoad(
            { filter: /.*/, namespace: "fixture" },
            ({ path: requested }) => ({
              contents: stubs[requested],
              loader: "js",
            })
          );
        },
      },
    ],
  });
  ({ CrossOverRunner } = await import(pathToFileURL(outfile).href));
  CrossOverRunner.toWineWindowsPath = async (sourcePath) => sourcePath;
});

after(async () => {
  delete fixtureGlobal.cerberusBottleInstallerFixture;
  await fs.rm(root, { recursive: true, force: true });
});

async function createInstaller(name: string) {
  const directory = path.join(root, name);
  await fs.mkdir(directory);
  const installerPath = path.join(directory, "setup.exe");
  await fs.writeFile(installerPath, "MZ");
  await fs.writeFile(path.join(directory, "fg-01.bin"), "fixture");
  return installerPath;
}

async function createBottle(name: string) {
  const bottleDir = path.join(fixture.bottles, name);
  const configPath = path.join(bottleDir, "cxbottle.conf");
  await fs.mkdir(bottleDir, { recursive: true });
  await fs.writeFile(configPath, originalConfig);
  return { bottleDir, configPath };
}

it("blocks installers sharing a bottle until cleanup finishes and permits another bottle", async () => {
  const head = await createBottle("Head Bottle");
  const other = await createBottle("Separate Bottle");
  await fs.symlink(head.bottleDir, path.join(fixture.bottles, "Head Alias"));
  const first = await createInstaller("First Game");
  const second = await createInstaller("Second Game");
  const firstClosed = once(fixture, "first closed");
  const secondClosed = once(fixture, "second closed");

  await CrossOverRunner.executeInstaller({
    installerPath: first,
    onExit: (code) => fixture.emit("first closed", code),
  });
  const safeConfig = await fs.readFile(head.configPath, "utf-8");
  assert.match(safeConfig, /"WINED3DMETAL" = "0"/);
  assert.match(safeConfig, /"WINEMSYNC" = "0"/);
  const activeTemp = path.join(
    head.bottleDir,
    "drive_c",
    "windows",
    "temp",
    "is-FIXTURE.tmp"
  );
  await fs.mkdir(activeTemp, { recursive: true });

  await assert.rejects(
    CrossOverRunner.executeInstaller({
      installerPath: second,
      bottleName: "Head Alias",
    }),
    { name: "InstallerBottleBusyError" }
  );
  assert.equal(fixture.children.length, 1);
  assert.deepEqual(fixture.flushes, [head.bottleDir]);
  assert.equal(await fs.readFile(head.configPath, "utf-8"), safeConfig);
  assert.equal(
    await fs.readlink(path.join(head.bottleDir, "drive_c", "_fg_inst")),
    path.dirname(first)
  );
  await fs.access(activeTemp);

  await CrossOverRunner.executeInstaller({
    installerPath: second,
    bottleName: "Separate Bottle",
    onExit: (code) => fixture.emit("second closed", code),
  });
  assert.deepEqual(fixture.flushes, [head.bottleDir, other.bottleDir]);
  const [firstChild, secondChild] = fixture.children;
  firstChild.emit("exit", 0);
  await assert.rejects(
    CrossOverRunner.executeInstaller({ installerPath: second }),
    /está em uso/
  );
  firstChild.emit("close", 0);
  await assert.rejects(
    CrossOverRunner.executeInstaller({ installerPath: second }),
    /está em uso/
  );
  assert.deepEqual(await firstClosed, [0]);
  assert.equal(await fs.readFile(head.configPath, "utf-8"), originalConfig);
  secondChild.emit("close", 0);
  assert.deepEqual(await secondClosed, [0]);
  assert.equal(await fs.readFile(other.configPath, "utf-8"), originalConfig);
});

it("waits for spawn, then restores and unlocks on an asynchronous start failure", async () => {
  const { configPath, bottleDir } = await createBottle("Start Failure");
  const installerPath = await createInstaller("Failing Game");
  const startError = Object.assign(new Error("spawn wine ENOENT"), {
    code: "ENOENT",
  });
  fixture.startError = startError;
  let exits = 0;
  try {
    const options = {
      installerPath,
      bottleName: "Start Failure",
      onExit: () => {
        exits += 1;
      },
    };
    await assert.rejects(CrossOverRunner.executeInstaller(options), startError);
    assert.equal(exits, 0);
    assert.equal(await fs.readFile(configPath, "utf-8"), originalConfig);
    await assert.rejects(
      fs.lstat(path.join(bottleDir, "drive_c", "_fg_inst")),
      { code: "ENOENT" }
    );
    await assert.rejects(fs.stat(`${configPath}.inst_bak`), { code: "ENOENT" });
    fixture.startError = null;
    const closed = once(fixture, "retry closed");
    assert.deepEqual(
      await CrossOverRunner.executeInstaller({
        ...options,
        onExit: () => fixture.emit("retry closed"),
      }),
      { spawned: true, pid: 123 }
    );
    (fixture.children.at(-1) as ChildProcess).emit("close", 0);
    await closed;
    assert.equal(await fs.readFile(configPath, "utf-8"), originalConfig);
  } finally {
    fixture.startError = null;
  }
});
