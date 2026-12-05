import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

async function loadRuntimeConfigService(t: TestContext) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "nx-rt-test-"));
  const key = "__nxRtTest" + randomUUID();
  const globals = globalThis as unknown as Record<string, unknown>;
  globals[key] = {};

  t.after(async () => {
    delete globals[key];
    await fs.rm(root, { recursive: true, force: true });
  });

  const stubs: Record<string, string> = {
    "@main/level":
      "export const db = {}; export const gamesSublevel = {}; export const levelKeys = { game: (s, o) => `${s}:${o}`, userPreferences: 'userPreferences' };",
    "@main/services/game-record-updater":
      "export const updateGameRecord = async () => {};",
    "@main/services/app-log-hub":
      "export const AppLogHub = { info() {}, warn() {}, step() {}, error() {}, success() {} };",
    "@main/services/controllers/controller-profile-service":
      "export const ControllerProfileService = { getState: async () => ({}), resolveProfileForSlot: () => ({}), exportMappingForApp: async () => {} };",
    "./nx-paths":
      "export const NxPathsService = { getHardwareInfo: () => ({ supports120Hz: false }), getAppSupportDirectory: async () => '/tmp', getDefaultAppSupportDirectory: () => '/tmp', getDiskFreeBytes: () => 0, isICloudDriveAvailable: () => false, getICloudRootDirectory: () => '/tmp/CloudDocs' };",
    "../nx-paths":
      "export const NxPathsService = { getHardwareInfo: () => ({ supports120Hz: false }), getAppSupportDirectory: async () => '/tmp', getDefaultAppSupportDirectory: () => '/tmp', getDiskFreeBytes: () => 20 * 1024 * 1024 * 1024, isICloudDriveAvailable: () => false, getICloudRootDirectory: () => '/tmp/CloudDocs' };",
    "./nx-scanner-service":
      "export const NxScannerService = { getSupportedLanguages: () => ({ defaultLanguage: null }) };",
    "../nx-scanner-service":
      "export const NxScannerService = { getSupportedLanguages: () => ({ defaultLanguage: null }) };",
    "@main/services/mac-folder-icon-service":
      "export const setMacFolderCoverIcon = async () => {}; export const resetMacFolderIcon = async () => {};",
  };

  const bundlePath = path.join(root, "nx-runtime-config.mjs");
  await build({
    entryPoints: [
      fileURLToPath(new URL("./nx-runtime-config-service.ts", import.meta.url)),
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
  )) as typeof import("./nx-runtime-config-service");
  return mod;
}

test("mergeEnvFileText strips CloudDocs paths, resets DM_TEX_RELEASE=1|2 and cleans stale OoT overrides", async (t) => {
  const { NxRuntimeConfigService, createDefaultRuntimeConfig } =
    await loadRuntimeConfigService(t);

  const cfg = createDefaultRuntimeConfig(false);
  const entries = NxRuntimeConfigService.buildEnvEntries(cfg, {
    titleId: "0400A3A01EE4C000",
    isOot: false,
    supports120Hz: true,
  });

  assert.equal("DM_FRAMEGEN" in entries, false);
  assert.equal("DM_SLOWFRAME" in entries, false);
  assert.equal("DM_SCREEN_MATCH" in entries, false);

  const existing = [
    "DM_SAVE=/Users/test/Library/Mobile Documents/com~apple~CloudDocs/nxnative_launcher/0400A3A01EE4C000/save",
    "DM_PSO_ARCHIVE=/Users/test/Library/Mobile Documents/com~apple~CloudDocs/nxnative_launcher/0400A3A01EE4C000/pso_archive",
    "DM_PSO_USER=/Users/test/Library/CloudDocs/pso_user.tsv",
    "DM_TEX_RELEASE=2",
    "DM_FRAMEGEN=0",
    "DM_FRAMEGEN_MAXK=2",
    "DM_PRESENT_LINK=1",
    "DM_RES_PRESET=1",
    "DM_UPSCALER=off",
    "CUSTOM_KEEP=yes",
  ].join("\n");

  const merged = NxRuntimeConfigService.mergeEnvFileText(
    existing,
    entries,
    false
  );

  assert.equal(merged.includes("CloudDocs"), false);
  assert.equal(merged.includes("Mobile Documents"), false);
  assert.equal(merged.includes("DM_FRAMEGEN_MAXK"), false);
  assert.equal(merged.includes("DM_PRESENT_LINK"), false);
  assert.equal(merged.includes("DM_RES_PRESET"), false);
  assert.equal(merged.includes("DM_UPSCALER"), false);
  assert.equal(merged.includes("DM_TEX_RELEASE=0"), true);
  assert.equal(merged.includes("DM_TEX_RELEASE=2"), false);
  assert.equal(merged.includes("CUSTOM_KEEP=yes"), true);
});

test("buildSwitchLaunchEnv forces local APFS save/PSO dirs, replaces /Volumes TMPDIR, and emits DM_SAVE_SYNC only when enabled", async (t) => {
  const { NxRuntimeConfigService, createDefaultRuntimeConfig } =
    await loadRuntimeConfigService(t);

  const cfg = createDefaultRuntimeConfig(false);
  const env = NxRuntimeConfigService.buildSwitchLaunchEnv({
    titleId: "0400a3a01ee4c000",
    appPath: "/Volumes/ExternalDrive/Games/Pokopia.app",
    isSwitch2: true,
    isOot: false,
    supports120Hz: false,
    config: cfg,
    profile: {
      enableRumble: true,
      rumbleStrength: 1.0,
      rumbleFloorBoost: false,
      mouseSensitivity: 1.0,
      mouseInvertX: false,
      mouseInvertY: false,
      mouseRightStickMode: "camera",
      mouseSwitch2Enabled: false,
      mouseSwitch2PointerSpeed: 1.0,
      mouseSwitch2LockCursor: false,
      mouseSwitch2PrimaryButton: "left",
      mouseSwitch2Side: "right",
      mouseSwitch2InvertY: false,
      mouseAsRightStick: false,
      keyboardBindings: { "1000": "X", "1001": "Y", "1002": "A" },
    },
    canonicalDataDir: "/Users/test/Library/Application Support/nxnative",
    appSupportDir:
      "/Volumes/ExternalDrive/Emulations/NativePort/NxNative_Data/AppSupport",
    logsDir: "/Users/test/Library/Logs/nxnative",
    tmpDir: "/Volumes/ExternalDrive/Staging/.tmp",
    icloudSyncRoot:
      "/Users/test/Library/Mobile Documents/com~apple~CloudDocs/nxnative_launcher",
    hostEnv: {
      HOME: "/Users/test",
      USER: "test",
      PATH: "/usr/bin:/bin",
    },
  });

  assert.equal(
    env.DM_SAVE,
    "/Users/test/Library/Application Support/nxnative/0400A3A01EE4C000/save"
  );
  assert.equal(
    env.DM_PSO_ARCHIVE,
    "/Users/test/Library/Application Support/nxnative/0400A3A01EE4C000/pso_archive"
  );
  assert.equal(
    env.DM_PSO_USER,
    "/Users/test/Library/Application Support/nxnative/0400A3A01EE4C000/pso_user.tsv"
  );
  assert.equal(env.TMPDIR.startsWith("/Volumes/"), false);
  assert.equal(
    env.DM_SAVE_SYNC,
    "/Users/test/Library/Mobile Documents/com~apple~CloudDocs/nxnative_launcher"
  );
  assert.equal(env.HOME, "/Users/test");
  assert.equal(env.USER, "test");
  assert.equal(env.PATH, "/usr/bin:/bin");
  assert.equal(env.DM_MOUSE_BTN_LEFT, "X");
  assert.equal(env.DM_MOUSE_BTN_MIDDLE, "Y");
  assert.equal(env.DM_MOUSE_BTN_RIGHT, "A");
});

test("Orbitals presets and 1080p60 DRS environment overrides", async (t) => {
  const { NxRuntimeConfigService, createDefaultRuntimeConfig } =
    await loadRuntimeConfigService(t);

  // Test Title ID and title detection
  assert.equal(NxRuntimeConfigService.isOrbitalsGame("040004F027560000"), true);
  assert.equal(NxRuntimeConfigService.isOrbitalsGame("040032B023CA4000"), true);
  assert.equal(NxRuntimeConfigService.isOrbitalsGame(null, "Orbitals"), true);
  assert.equal(
    NxRuntimeConfigService.isOrbitalsGame("0100000000010000"),
    false
  );

  // Test built-in presets
  const presets = NxRuntimeConfigService.getBuiltInPresets(
    "040004F027560000",
    "Orbitals"
  );
  assert.ok(presets.length >= 3);
  const drsPreset = presets.find(
    (p: any) => p.id === "builtin_orbitals_1080p60_drs"
  );
  assert.ok(drsPreset, "Should include builtin_orbitals_1080p60_drs");
  assert.equal(drsPreset?.config.enable60FPS, true);
  assert.equal(drsPreset?.config.isDockedMode, true);
  assert.equal(drsPreset?.config.enableMetalFXUpscale, false);

  // Test environment generation
  const cfg = {
    ...createDefaultRuntimeConfig(false),
    enable60FPS: true,
    isDockedMode: true,
    enableMetalFXUpscale: false,
  };
  const envMap = NxRuntimeConfigService.buildEnvEntries(cfg, {
    titleId: "040004F027560000",
    isOot: false,
    supports120Hz: false,
    appPath: "/Volumes/ExternalDrive/Games/Orbitals.app",
  });

  assert.equal(envMap.DM_OPMODE, "1");
  assert.equal(envMap.DM_FPS_TARGET, "60");
  assert.equal(envMap.DM_PRESENT_UPSCALE, "off");
  assert.equal(envMap.DM_NVN_ENC_THREAD, "1");
  assert.equal(envMap.DM_FRAME_WG, "1");
  assert.equal(envMap.DM_PSO_PREBUILD, "1");
  assert.equal(envMap.DM_HDR, "0");
  assert.equal(envMap.DM_UE_TEXTURE_POOL, "1000");
  assert.equal(envMap.DM_NVN_COND_CONSERVATIVE, "1");
  assert.equal(envMap.DM_NVN_RT_LOSSY, "1");
  assert.equal(envMap.DM_NVN_POOL_SKIP_RETIRED, "1");
  assert.equal(envMap.DM_TEX_RELEASE, "0");
  assert.equal(envMap.DM_THERMAL_CAP, "0");
  assert.equal(envMap.DM_FPS_HOLD, "off");
  assert.equal(envMap.DM_DYNAMIC_RESOLUTION, "1");

  // Test Framegen and Preset ID for Orbitals
  const cfgWithFgAndPreset = {
    ...cfg,
    selectedPresetId: "builtin_orbitals_1080p60_drs",
    ootExperimentalFrameGen: true,
    ootFrameGenMaxK: 2 as const,
  };
  const envMapFg = NxRuntimeConfigService.buildEnvEntries(cfgWithFgAndPreset, {
    titleId: "040004F027560000",
    isOot: false,
    supports120Hz: false,
    appPath: "/Volumes/ExternalDrive/Games/Orbitals.app",
  });
  assert.equal(envMapFg.DM_PRESET_ID, "builtin_orbitals_1080p60_drs");
  assert.equal(envMapFg.DM_FRAMEGEN, "1");
  assert.equal(envMapFg.DM_SLOWFRAME, "1");
  assert.equal(envMapFg.DM_FRAMEGEN_MAXK, "2");

  // Test parseEnvContent with DM_PRESET_ID
  const parsed = NxRuntimeConfigService.parseEnvContent(
    "DM_PRESET_ID=builtin_orbitals_1080p60_drs\nDM_FPS_TARGET=60"
  );
  assert.equal(parsed.selectedPresetId, "builtin_orbitals_1080p60_drs");
  assert.equal(parsed.enable60FPS, true);
});

test("Zelda OoT calibrated presets and env generation", async (t) => {
  const { NxRuntimeConfigService, createDefaultRuntimeConfig } =
    await loadRuntimeConfigService(t);

  const presets = NxRuntimeConfigService.getBuiltInPresets(
    "0400486024DEC000",
    "The Legend of Zelda: Ocarina of Time"
  );
  assert.equal(presets.length, 6);
  assert.deepEqual(
    presets.map((p: { id: string }) => p.id),
    [
      "builtin_oot_lightest",
      "builtin_oot_8gb",
      "builtin_oot_balanced",
      "builtin_oot_sharp",
      "builtin_oot_best",
      "builtin_oot_1080p_native",
    ]
  );

  const native1080p = presets.find(
    (p: { id: string }) => p.id === "builtin_oot_1080p_native"
  );
  assert.ok(native1080p, "Should include builtin_oot_1080p_native");
  assert.equal(native1080p.config.isDockedMode, true);
  assert.equal(native1080p.config.renderScale, 1.0);
  assert.equal(native1080p.config.enableMetalFXUpscale, false);
  assert.equal(native1080p.config.ootUpscalerMode, "off");
  assert.equal(native1080p.config.ootExperimentalFrameGen, false);

  const ootDefault = createDefaultRuntimeConfig(true);
  assert.equal(ootDefault.isDockedMode, false);
  assert.equal(ootDefault.enableMetalFXUpscale, true);
  assert.equal(ootDefault.ootUpscalerMode, "metalfx");
  assert.equal(ootDefault.anisotropicFiltering, 16);
  assert.equal(ootDefault.textureMipSkip, 512);
  assert.equal(ootDefault.ootExperimentalFrameGen, false);

  const envMap = NxRuntimeConfigService.buildEnvEntries(
    { ...ootDefault, fpsTarget: 40, oot16GBRamMode: true },
    {
      titleId: "0400486024DEC000",
      isOot: true,
      supports120Hz: true,
      appPath: "/Applications/Ocarina of Time.app",
    }
  );
  assert.equal(envMap.DM_OPMODE, "0");
  assert.equal(envMap.DM_FPS_TARGET, "40");
  assert.equal(envMap.DM_PRESENT_UPSCALE, "metalfx");
  assert.equal(envMap.DM_UPSCALER, "metalfx");
  assert.equal(envMap.DM_NVN_ANISO, "16");
  assert.equal(envMap.DM_NVN_TEX_MIP_SKIP, "512");
  assert.equal(envMap.DM_PSO_MTL4, "1");
  assert.equal(envMap.DM_PSO_PREBUILD, "1");
  assert.equal(envMap.DM_GUEST_FILE, "1");
  assert.equal(envMap.DM_FRAMEGEN, "0");
  assert.ok(Number.parseInt(envMap.DM_MEM_CAP_GB, 10) >= 8);
});
