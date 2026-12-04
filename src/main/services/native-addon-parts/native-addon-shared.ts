import type { ProcessPayload } from "../download/types";
import type { EpicProcessNode } from "../epic/managed-process-tracker";
import type { BuildLocalGameSnapshotInput, BuildLocalGameSnapshotPipelineInput, BuildSnapshotAggregateHashInput, DeleteLocalSaveTarget, DeleteLocalSaveTargetsResult, GameSaveRules, GetSaveRulesForGameInput, NativeLocalGameSnapshotPipelineResult, ReplaceRestoreTarget, ReplaceRestoreTargetsResult, ResolveRestoreTargetsInput, ResolveRestoreTargetsResult, VerifyDownloadedRestoreFileResult, CheckCloudSaveCustomPathOverlapInput, CheckCloudSaveCustomPathOverlapResult } from "@types";

export type NativeProcessProfileImageResponse = {
  imagePath?: string;
  image_path?: string;
  mimeType?: string;
  mime_type?: string;
};

export type NativeProcessSizedImageResponse = NativeProcessProfileImageResponse & {
  isAnimated?: boolean;
  is_animated?: boolean;
};

export type NativeActiveWindowResponse = {
  windowId?: string;
  window_id?: string;
  processId?: number;
  process_id?: number;
};

export interface ScreenshotInputNativeConfig {
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  gamepadEnabled: boolean;
  gamepadButtons: string[];
}

export interface ScreenshotInputNativeEvent {
  kind: string;
  source: string;
  backend: string;
}

export interface ScreenshotInputNativeStatus {
  keyboardBackend: string;
  gamepadBackend: string;
  keyboardError?: string | null;
  gamepadError?: string | null;
  waylandSession: boolean;
}

export type NativeScreenRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type NativeWindowBoundsResponse = {
  frame: NativeScreenRect;
  client: NativeScreenRect;
};

export type NativeDesktopFrameResponse = {
  width: number;
  height: number;
  pixels: Buffer;
};

export type NativeBgraScreenshotOptions = {
  pixels: Buffer;
  width: number;
  height: number;
  quality: number;
  previewMaxWidth: number;
  previewQuality: number;
};

export type NativeEncodedScreenshotResponse = {
  jpeg: Buffer;
  preview: Buffer;
};

export type NativeForegroundWindowResponse = {
  windowHandle?: string;
  window_handle?: string;
  processId?: number;
  process_id?: number;
};

export type InPlaceExtractionOptions = {
  archivePath: string;
  outputPath: string;
  passwords: string[];
  allowFresh: boolean;
  // Hydra recorded starting an in-place extraction of this archive.
  resume: boolean;
};

export type InPlaceExtractionResult = {
  status: "finished" | "unavailable" | "failed";
  message?: string | null;
};

export type NativeProcessPayload = ProcessPayload &
  Pick<
    EpicProcessNode,
    | "startTime"
    | "invocationId"
    | "winePrefixPath"
    | "peExecutablePath"
    | "inspectionComplete"
  >;

export type HydraNativeModule = {
  torrentInitialize: (port: number) => Promise<void>;
  torrentRequest: (method: string, paramsJson: string) => Promise<string>;
  torrentShutdown: () => Promise<void>;
  processProfileImage: (
    imagePath: string,
    targetExtension?: string
  ) => NativeProcessProfileImageResponse;
  processImage: (
    imagePath: string,
    outputPathBase: string,
    width: number,
    height: number,
    preserveAnimation: boolean
  ) => Promise<NativeProcessSizedImageResponse>;
  listProcesses: () => NativeProcessPayload[];
  getLinuxActiveWindow: () => NativeActiveWindowResponse | null;
  startScreenshotInput: (
    config: ScreenshotInputNativeConfig,
    callback: (event: ScreenshotInputNativeEvent) => void
  ) => ScreenshotInputNativeStatus;
  updateScreenshotInputBinding: (
    config: ScreenshotInputNativeConfig
  ) => boolean;
  stopScreenshotInput: () => void;
  probeScreenshotInput: (
    config: ScreenshotInputNativeConfig
  ) => ScreenshotInputNativeStatus;
  getWindowsForegroundWindow?: () => NativeForegroundWindowResponse | null;
  getLinuxWindowClientPid?: (windowId: string) => number | null;
  getKdeFocusedProcessId?: () => number | null;
  startKdeFocusWatch?: () => void;
  stopKdeFocusWatch?: () => void;
  getWindowsWindowBounds?: (
    windowHandle: string
  ) => NativeWindowBoundsResponse | null;
  prepareWindowsDesktopCapture?: () => Promise<void>;
  releaseWindowsDesktopCapture?: () => Promise<void>;
  captureWindowsDesktopFrame?: (
    windowHandle: string
  ) => Promise<NativeDesktopFrameResponse | null>;
  encodeBgraScreenshot: (
    options: NativeBgraScreenshotOptions
  ) => Promise<NativeEncodedScreenshotResponse>;
  extractArchiveInPlace: (
    options: InPlaceExtractionOptions,
    onProgress: (fraction: number) => void
  ) => Promise<InPlaceExtractionResult>;
  inPlaceJournalExists: (archivePath: string) => boolean;
  buildLocalGameSnapshotPipeline: (
    input: BuildLocalGameSnapshotPipelineInput
  ) => Promise<NativeLocalGameSnapshotPipelineResult>;
  buildLocalGameSnapshot: (
    input: BuildLocalGameSnapshotInput
  ) => Promise<NativeLocalGameSnapshotPipelineResult>;
  getSaveRulesForGame: (
    input: GetSaveRulesForGameInput
  ) => Promise<GameSaveRules>;
  buildSnapshotAggregateHash: (
    input: BuildSnapshotAggregateHashInput
  ) => string;
  checkCloudSaveCustomPathOverlap: (
    input: CheckCloudSaveCustomPathOverlapInput
  ) => CheckCloudSaveCustomPathOverlapResult;
  uploadLocalSaveBlob: (
    absolutePath: string,
    uploadUrl: string,
    contentLength: string,
    checksumSha256: string
  ) => Promise<void>;
  resolveRestoreTargets: (
    input: ResolveRestoreTargetsInput
  ) => Promise<ResolveRestoreTargetsResult>;
  downloadRestoreBlobToTemp: (
    snapshotId: string,
    hash: string,
    expectedSizeBytes: number,
    downloadUrl: string,
    tempRoot: string
  ) => Promise<string>;
  verifyDownloadedRestoreFile: (
    tempPath: string,
    expectedHash: string
  ) => Promise<VerifyDownloadedRestoreFileResult>;
  shouldSkipRestoreFile: (
    localPath: string,
    expectedHash: string
  ) => Promise<boolean>;
  replaceRestoreTargets: (
    files: ReplaceRestoreTarget[]
  ) => Promise<ReplaceRestoreTargetsResult>;
  deleteLocalSaveTargets: (
    files: DeleteLocalSaveTarget[],
    cleanupRootPaths?: string[]
  ) => Promise<DeleteLocalSaveTargetsResult>;
  cleanupRestoreTempSnapshot: (
    snapshotId: string,
    tempRoot: string
  ) => Promise<void>;
};

export type SystemProcessMap = {
  processMap: Record<string, string[]>;
  winePrefixMap: Record<string, string>;
  processTree?: EpicProcessNode[];
  linuxProcesses: Array<{
    name: string;
    cwd: string;
    exe: string;
    pid: number;
    appImagePath: string | null;
    steamCompatDataPath: string | null;
  }>;
};

export const WORKER_CODE = `
const { workerData, parentPort } = require('worker_threads');
const path = require('path');
const addon = require(workerData.addonPath);
const platform = process.platform;

function buildMaps(processes) {
  const processMap = Object.create(null);
  const winePrefixMap = Object.create(null);
  const linuxProcesses = [];
  const processTree = [];

  for (const proc of processes) {
    processTree.push({
      pid: proc.pid,
      parentPid: proc.parentPid,
      exe: proc.exe,
      cwd: proc.cwd,
      startTime: proc.startTime,
      invocationId: proc.invocationId,
      winePrefixPath: proc.winePrefixPath,
      peExecutablePath: proc.peExecutablePath,
      inspectionComplete: proc.inspectionComplete,
    });
    const key = proc.name && proc.name.toLowerCase();
    const value = platform === 'win32'
      ? proc.exe
      : path.join(proc.cwd || '', proc.name || '');

    if (!key || !value) continue;

    const steamCompatDataPath = proc.environ && proc.environ.STEAM_COMPAT_DATA_PATH;
    if (steamCompatDataPath) winePrefixMap[value] = steamCompatDataPath;

    if (platform === 'linux') {
      const appImagePath = proc.environ && proc.environ.APPIMAGE;
      linuxProcesses.push({
        name: key,
        cwd: (proc.cwd || '').toLowerCase(),
        exe: (proc.exe || '').toLowerCase(),
        pid: proc.pid,
        appImagePath: appImagePath ? appImagePath.toLowerCase() : null,
        steamCompatDataPath: steamCompatDataPath ? steamCompatDataPath.toLowerCase() : null,
      });
    }

    if (!processMap[key]) processMap[key] = [];
    processMap[key].push(value);
  }

  return { processMap, winePrefixMap, linuxProcesses, processTree };
}

parentPort.on('message', (type) => {
  try {
    const processes = addon.listProcesses();
    if (type === 'map') {
      parentPort.postMessage({ type: 'map', result: buildMaps(processes) });
    } else {
      parentPort.postMessage({ type: 'list', result: processes });
    }
  } catch (_) {
    if (type === 'map') {
      parentPort.postMessage({ type: 'map', result: null });
    } else {
      parentPort.postMessage({ type: 'list', result: [] });
    }
  }
});
`;

export type PendingResolver =
  | { type: "list"; resolve: (p: NativeProcessPayload[]) => void }
  | { type: "map"; resolve: (m: SystemProcessMap | null) => void };
