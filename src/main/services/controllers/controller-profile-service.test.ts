import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { MacBluetoothDiagnosticsService } from "./mac-bluetooth-diagnostics-service.js";

async function loadControllerProfileService(t: TestContext) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ctrl-prof-test-"));
  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  const stubs: Record<string, string> = {
    "@main/level":
      "export const controllerProfilesSublevel = { get: async () => null, put: async () => {} };",
    "@main/services/app-log-hub":
      "export const AppLogHub = { info() {}, warn() {}, error() {}, step() {}, success() {} };",
    "@main/services/nxnative/nx-paths":
      "export const NxPathsService = { getAppSupportDirectory: async () => '/tmp', getDefaultAppSupportDirectory: () => '/tmp', getOutputDirectory: async () => '/tmp' };",
  };

  const bundlePath = path.join(root, "controller-profile-service.mjs");
  await build({
    entryPoints: [
      fileURLToPath(
        new URL("./controller-profile-service.ts", import.meta.url)
      ),
    ],
    outfile: bundlePath,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    plugins: [
      {
        name: "stubs",
        setup(builder) {
          builder.onResolve({ filter: /.*/ }, (args) => {
            if (Object.hasOwn(stubs, args.path)) {
              return { path: args.path, namespace: "test" };
            }
            return undefined;
          });
          builder.onLoad({ filter: /.*/, namespace: "test" }, (args) => ({
            contents: stubs[args.path],
            loader: "js",
          }));
        },
      },
    ],
  });

  const mod = (await import(
    pathToFileURL(bundlePath).href
  )) as typeof import("./controller-profile-service");
  return mod;
}

test("includes factory profile for 8BitDo Ultimate with Xbox layout and MFi backend", async (t) => {
  const { createFactoryProfiles } = await loadControllerProfileService(t);
  const profiles = createFactoryProfiles();
  assert.equal(profiles.length, 4);

  const eightbitdo = profiles.find((p) => p.name.includes("8BitDo"));
  assert.ok(eightbitdo, "Profile for 8BitDo must exist");
  assert.equal(eightbitdo.sdlDriverBackend, "mfi");
  assert.match(eightbitdo.targetDeviceName, /8BitDo/);
  assert.equal(eightbitdo.gamepadBindings.buttonA, "A");
  assert.equal(eightbitdo.gamepadBindings.buttonB, "B");
});

test("builds CrossOver / Wine env with accurate 8BitDo MGX HID mapping and native MFi driver on macOS", async (t) => {
  const { ControllerProfileService, createFactoryProfiles } =
    await loadControllerProfileService(t);
  const factory = createFactoryProfiles();
  const eightbitdo = factory.find((p) => p.name.includes("8BitDo"))!;

  const env = await ControllerProfileService.buildCrossOverControllerEnv({
    controllerProfileId: eightbitdo.id,
  });

  assert.ok(env.SDL_GAMECONTROLLERCONFIG);
  assert.match(
    env.SDL_GAMECONTROLLERCONFIG,
    /05004079c82d00000b20000001000000,8BitDo Ultimate MGX,.*lefttrigger:a5,righttrigger:a4.*leftshoulder:b6.*rightshoulder:b7.*dpup:h0\.1/
  );
  assert.match(
    env.SDL_GAMECONTROLLERCONFIG,
    /05000000c82d00000b20000000010000,8BitDo Ultimate MGX \(Bluetooth\)/
  );
  assert.match(
    env.SDL_GAMECONTROLLERCONFIG,
    /03000000c82d00000b20000000010000,8BitDo Ultimate MGX \(USB\)/
  );
  assert.match(
    env.SDL_GAMECONTROLLERCONFIG,
    /03000000c82d00001b30000001000000,8BitDo Ultimate 2C Wireless/
  );

  if (process.platform === "darwin") {
    assert.equal(env.SDL_HINT_JOYSTICK_ALLOW_BACKGROUND_EVENTS, "1");
    // 8BitDo Ultimate MGX uses native macOS MFi/GCController by default
    assert.equal(env.SDL_JOYSTICK_HIDAPI, "0");
    assert.equal(env.SDL_JOYSTICK_HIDAPI_XBOX, "0");
    assert.equal(env.SDL_JOYSTICK_MFI, "1");
  }
});

test("restarts gamecontrollerd daemon cleanly on macOS", async () => {
  const res =
    await MacBluetoothDiagnosticsService.restartGameControllerDaemon();
  if (process.platform === "darwin") {
    assert.equal(res.success, true);
    assert.match(res.message, /gamecontrollerd/);
  }
});

test("inspects bluetooth hardware and identifies audio / gamepad coexistence", async () => {
  const diag = await MacBluetoothDiagnosticsService.getDiagnostics();
  assert.equal(typeof diag.hasAirPodsOrAudioConnected, "boolean");
  assert.ok(Array.isArray(diag.connectedAudioDevices));
  assert.ok(Array.isArray(diag.gamepadDevices));

  if (process.platform === "darwin") {
    assert.equal(typeof diag.isGameModeCapable, "boolean");
  }
});

test("profileToExportDict respects explicit mouseAsRightStick=false even when mouseMode is auto", async () => {
  const { createBaseProfile, profileToExportDict } = await import(
    "./layers/controller-profile-shared.ts"
  );
  const profile = createBaseProfile({
    id: "test-mouse-profile",
    name: "Test Mouse",
    mouseMode: "auto",
    mouseAsRightStick: false,
    mouseInvertX: true,
    mouseInvertY: true,
    mouseSwitch2Enabled: true,
    mouseSwitch2Side: "left",
    mouseSwitch2PrimaryButton: "right",
    mouseSwitch2InvertY: true,
  });

  const exported = profileToExportDict(profile);
  assert.equal(exported.mouseAsRightStick, false);
  assert.equal(exported.mouseInvertX, true);
  assert.equal(exported.mouseInvertY, true);
  assert.equal(exported.mouseSwitch2Enabled, true);
  assert.equal(exported.mouseSwitch2Side, "left");
  assert.equal(exported.mouseSwitch2PrimaryButton, "right");
  assert.equal(exported.mouseSwitch2InvertY, true);
});
