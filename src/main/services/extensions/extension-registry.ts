import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { decryptExtensionBundle } from "./extension-crypto.js";
import { executeExtensionScript } from "./extension-sandbox.js";
import type {
  ExtensionBundlePayload,
  ExtensionFeedItem,
  ExtensionManifest,
  ExtensionScraperLink,
  ExtensionScraperSearchResult,
} from "./extension-types.js";

const nodeRequire = createRequire(import.meta.url);

export interface RegistryLogger {
  info: (message: string, ...args: any[]) => void;
  warn: (message: string, ...args: any[]) => void;
  error: (message: string, ...args: any[]) => void;
}

const defaultLogger: RegistryLogger = {
  info: (msg, ...args) => console.log(`[ExtensionRegistry] ${msg}`, ...args),
  warn: (msg, ...args) => console.warn(`[ExtensionRegistry] ${msg}`, ...args),
  error: (msg, ...args) => console.error(`[ExtensionRegistry] ${msg}`, ...args),
};

let activeLogger: RegistryLogger = defaultLogger;

export function setExtensionRegistryLogger(logger: RegistryLogger): void {
  activeLogger = logger;
}

class ExtensionRegistryImpl {
  private loadedBundles = new Map<string, ExtensionBundlePayload>();
  private initialized = false;

  public getExtensionDirectories(): string[] {
    const dirs: string[] = [];

    // 1. App bundled resources
    let bundledDir = path.join(process.cwd(), "resources", "extensions");
    try {
      const proc = process as any;
      if (proc.resourcesPath && fs.existsSync(path.join(proc.resourcesPath, "extensions"))) {
        bundledDir = path.join(proc.resourcesPath, "extensions");
      }
    } catch {
      // Fallback to process.cwd()
    }
    dirs.push(bundledDir);

    // 2. User data extensions folder
    try {
      const electron = nodeRequire("electron");
      if (electron?.app?.getPath) {
        const userData = electron.app.getPath("userData");
        if (userData) {
          dirs.push(path.join(userData, "extensions"));
        }
      }
    } catch {
      // Not running in Electron process
    }

    // 3. Local working folder for dev/staging
    dirs.push(path.join(process.cwd(), ".cerberus-data", "extensions"));

    return dirs;
  }

  public async initialize(): Promise<void> {
    if (this.initialized) return;

    const directories = this.getExtensionDirectories();
    for (const dir of directories) {
      if (!fs.existsSync(dir)) continue;

      try {
        const files = await fs.promises.readdir(dir);
        for (const file of files) {
          if (!file.endsWith(".cext")) continue;
          const fullPath = path.join(dir, file);
          await this.loadExtensionFile(fullPath);
        }
      } catch (err) {
        activeLogger.warn(`Failed to read directory ${dir}`, err);
      }
    }

    this.initialized = true;
    activeLogger.info(
      `Initialized with ${this.loadedBundles.size} extensions`
    );
  }

  public async loadExtensionFile(filePath: string): Promise<boolean> {
    try {
      const buffer = await fs.promises.readFile(filePath);
      return this.loadBundleFromBuffer(buffer);
    } catch (err) {
      activeLogger.error(`Error loading bundle ${filePath}`, err);
      return false;
    }
  }

  public loadBundleFromBuffer(buffer: Buffer): boolean {
    try {
      const payload = decryptExtensionBundle(buffer);
      if (!payload?.manifest?.id || !payload?.code) {
        throw new Error("Invalid bundle payload: missing id or code");
      }
      this.loadedBundles.set(payload.manifest.id, payload);
      activeLogger.info(
        `Loaded extension: ${payload.manifest.name} (${payload.manifest.id} v${payload.manifest.version})`
      );
      return true;
    } catch (err) {
      activeLogger.error("Failed to decrypt extension bundle", err);
      return false;
    }
  }

  public hasExtension(id: string): boolean {
    return this.loadedBundles.has(id);
  }

  public getInstalledExtensions(): ExtensionManifest[] {
    return Array.from(this.loadedBundles.values()).map((p) => p.manifest);
  }

  public async getFeed(
    extensionId: string,
    category?: string
  ): Promise<ExtensionFeedItem[]> {
    const payload = this.loadedBundles.get(extensionId);
    if (!payload) {
      throw new Error(`Extension ${extensionId} is not installed`);
    }

    const { exports, context } = executeExtensionScript(payload);
    if (typeof exports.getFeed !== "function") {
      throw new Error(`Extension ${extensionId} does not export getFeed()`);
    }

    return await exports.getFeed(context, category);
  }

  public async search(
    extensionId: string,
    query: string
  ): Promise<ExtensionScraperSearchResult[]> {
    const payload = this.loadedBundles.get(extensionId);
    if (!payload) {
      throw new Error(`Extension ${extensionId} is not installed`);
    }

    const { exports, context } = executeExtensionScript(payload);
    if (typeof exports.search !== "function") {
      throw new Error(`Extension ${extensionId} does not export search()`);
    }

    return await exports.search(context, query);
  }

  public async extractLinks(
    extensionId: string,
    url: string
  ): Promise<ExtensionScraperLink[]> {
    const payload = this.loadedBundles.get(extensionId);
    if (!payload) {
      throw new Error(`Extension ${extensionId} is not installed`);
    }

    const { exports, context } = executeExtensionScript(payload);
    if (typeof exports.extractLinks !== "function") {
      throw new Error(`Extension ${extensionId} does not export extractLinks()`);
    }

    return await exports.extractLinks(context, url);
  }

  public async runAction(
    extensionId: string,
    params?: Record<string, any>
  ): Promise<any> {
    const payload = this.loadedBundles.get(extensionId);
    if (!payload) {
      throw new Error(`Extension ${extensionId} is not installed`);
    }

    const { exports, context } = executeExtensionScript(payload, params);
    if (typeof exports.runAction === "function") {
      return await exports.runAction(context, params);
    }
    if (typeof exports.execute === "function") {
      return await exports.execute(context, params);
    }

    throw new Error(
      `Extension ${extensionId} does not export runAction() or execute()`
    );
  }
}

export const ExtensionRegistry = new ExtensionRegistryImpl();
