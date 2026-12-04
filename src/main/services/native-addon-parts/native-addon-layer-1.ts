import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { Worker } from "node:worker_threads";
import { app } from "electron";
import { logger } from "../logger";
import { WORKER_CODE } from "./native-addon-shared";
import type { ScreenshotInputNativeConfig, ScreenshotInputNativeEvent, NativeProcessPayload, HydraNativeModule, SystemProcessMap, PendingResolver } from "./native-addon-shared";

export class NativeAddonLayer1 {
  protected static nativeModule: HydraNativeModule | null = null;

  protected static worker: Worker | null = null;

  protected static pendingResolvers: PendingResolver[] = [];

  protected static resolveAddonPath() {
    if (app.isPackaged) {
      return path.join(
        process.resourcesPath,
        "hydra-native",
        "hydra-native.node"
      );
    }

    return path.join(app.getAppPath(), "hydra-native", "hydra-native.node");
  }

  protected static load() {
    if (this.nativeModule) return this.nativeModule;

    const addonPath = this.resolveAddonPath();

    if (!fs.existsSync(addonPath)) {
      throw new Error("Cerberus native module is missing");
    }

    const require = createRequire(import.meta.url);
    const nativeModule = require(addonPath) as HydraNativeModule;

    this.nativeModule = nativeModule;

    return nativeModule;
  }

  public static torrentInitialize(port: number) {
    return this.load().torrentInitialize(port);
  }

  public static torrentRequest(method: string, paramsJson: string) {
    return this.load().torrentRequest(method, paramsJson);
  }

  public static torrentShutdown() {
    // Quitting an app which never used torrenting must not load the addon.
    return this.nativeModule?.torrentShutdown() ?? Promise.resolve();
  }

  public static getAddonPath() {
    const addonPath = this.resolveAddonPath();
    return fs.existsSync(addonPath) ? addonPath : null;
  }

  protected static drainResolvers() {
    const drained = this.pendingResolvers.splice(0);
    for (const pending of drained) {
      if (pending.type === "list") pending.resolve([]);
      else pending.resolve(null);
    }
  }

  protected static getWorker(): Worker {
    if (this.worker) return this.worker;

    const addonPath = this.resolveAddonPath();

    if (!fs.existsSync(addonPath)) {
      throw new Error("Cerberus native module is missing");
    }

    this.worker = new Worker(WORKER_CODE, {
      eval: true,
      workerData: { addonPath },
    });

    this.worker.on("message", ({ result }) => {
      const pending = this.pendingResolvers.shift();
      if (!pending) return;
      if (pending.type === "list") {
        (pending.resolve as (p: NativeProcessPayload[]) => void)(
          (result as NativeProcessPayload[]).filter(
            (p): p is NativeProcessPayload =>
              typeof p?.pid === "number" &&
              typeof p?.name === "string" &&
              p.name.length > 0
          )
        );
      } else {
        (pending.resolve as (m: SystemProcessMap | null) => void)(
          result as SystemProcessMap | null
        );
      }
    });

    this.worker.on("error", (error) => {
      logger.error("Process list worker error", error);
      this.drainResolvers();
    });

    this.worker.on("exit", (code) => {
      if (code !== 0)
        logger.error(`Process list worker exited with code ${code}`);
      this.worker = null;
      this.drainResolvers();
    });

    return this.worker;
  }

  public static processProfileImage(
    imagePath: string,
    targetExtension = "webp"
  ) {
    try {
      const response = this.load().processProfileImage(
        imagePath,
        targetExtension
      );

      const normalizedImagePath = response.imagePath ?? response.image_path;
      const normalizedMimeType = response.mimeType ?? response.mime_type;

      if (!normalizedImagePath || !normalizedMimeType) {
        throw new Error("Cerberus native module returned an invalid payload");
      }

      return {
        imagePath: normalizedImagePath,
        mimeType: normalizedMimeType,
      };
    } catch (error) {
      logger.error("Failed to process profile image via native addon", error);
      throw error;
    }
  }

  public static async processImage(
    imagePath: string,
    outputPathBase: string,
    width: number,
    height: number,
    preserveAnimation: boolean
  ) {
    try {
      const response = await this.load().processImage(
        imagePath,
        outputPathBase,
        width,
        height,
        preserveAnimation
      );

      const normalizedImagePath = response.imagePath ?? response.image_path;
      const normalizedMimeType = response.mimeType ?? response.mime_type;
      const normalizedIsAnimated =
        response.isAnimated ?? response.is_animated ?? false;

      if (!normalizedImagePath || !normalizedMimeType) {
        throw new Error("Cerberus native module returned an invalid payload");
      }

      return {
        imagePath: normalizedImagePath,
        mimeType: normalizedMimeType,
        isAnimated: normalizedIsAnimated,
      };
    } catch (error) {
      logger.error("Failed to process friend image via native addon", error);
      throw error;
    }
  }

  public static listProcesses(): Promise<NativeProcessPayload[]> {
    return new Promise((resolve) => {
      try {
        const worker = this.getWorker();
        this.pendingResolvers.push({ type: "list", resolve });
        worker.postMessage("list");
      } catch {
        resolve([]);
      }
    });
  }

  public static getLinuxActiveWindow() {
    if (process.platform !== "linux") return null;

    try {
      const response = this.load().getLinuxActiveWindow();
      if (!response) return null;

      const windowId = response.windowId ?? response.window_id;
      if (!windowId) return null;

      return {
        windowId,
        processId: response.processId ?? response.process_id ?? null,
      };
    } catch (error) {
      logger.error("Failed to identify active Linux window", error);
      return null;
    }
  }

  public static startScreenshotInput(
    config: ScreenshotInputNativeConfig,
    callback: (event: ScreenshotInputNativeEvent) => void
  ) {
    return this.load().startScreenshotInput(config, callback);
  }

  public static updateScreenshotInputBinding(
    config: ScreenshotInputNativeConfig
  ) {
    return this.load().updateScreenshotInputBinding(config);
  }

  public static stopScreenshotInput() {
    this.nativeModule?.stopScreenshotInput();
  }

  public static probeScreenshotInput(config: ScreenshotInputNativeConfig) {
    return this.load().probeScreenshotInput(config);
  }

  public static getWindowsForegroundWindow() {
    if (process.platform !== "win32") return null;

    try {
      const getForegroundWindow = this.load().getWindowsForegroundWindow;
      if (!getForegroundWindow) return undefined;

      const response = getForegroundWindow();
      if (!response) return null;

      const windowHandle = response.windowHandle ?? response.window_handle;
      const processId = response.processId ?? response.process_id;
      if (!windowHandle || !processId) return null;

      return { windowHandle, processId };
    } catch (error) {
      logger.error("Failed to identify the Windows foreground window", error);
      return undefined;
    }
  }
}
