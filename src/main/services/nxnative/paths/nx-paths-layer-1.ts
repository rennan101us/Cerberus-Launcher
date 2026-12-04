import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { UserPreferences } from "@types";
import { db, levelKeys } from "@main/level";
import { CerberusPathsService } from "../../cerberus-paths";

export class NxPathsServiceLayer1 {
  protected static async getPrefs(): Promise<UserPreferences | null> {
    try {
      return (await db.get<string, UserPreferences>(levelKeys.userPreferences, {
        valueEncoding: "json",
      })) as UserPreferences;
    } catch {
      return null;
    }
  }

  public static isValidNxnativeDirectory(dirPath: string): boolean {
    if (!dirPath) return false;
    const scriptPath = path.join(dirPath, "scripts", "build_ipa_from_nsp.py");
    const dmPath = path.join(dirPath, "dm");
    return fs.existsSync(scriptPath) && fs.existsSync(dmPath);
  }

  public static isValidNx2AndroidDirectory(dirPath: string): boolean {
    if (!dirPath) return false;
    return fs.existsSync(path.join(dirPath, "porter"));
  }

  public static getDefaultEnginesDirectory(cacheRoot?: string | null): string {
    const root = CerberusPathsService.getCacheRootSync(cacheRoot);
    return path.join(root, "Engines");
  }

  public static async resolveNxnativePath(
    overridePath?: string | null
  ): Promise<{ path: string; isValid: boolean }> {
    const prefs = await this.getPrefs();
    const cacheRoot = await CerberusPathsService.getCacheRoot(prefs);
    const appBundleDir = CerberusPathsService.getAppBundleDir();
    const enginesDir = path.join(cacheRoot, "Engines");
    const candidates: string[] = [];

    const addCandidate = (p?: string | null) => {
      const trimmed = p?.trim();
      if (!trimmed) return;
      const resolved = path.resolve(trimmed);
      candidates.push(resolved);
      candidates.push(path.join(resolved, "nxnative"));
    };

    addCandidate(overridePath);
    addCandidate(prefs?.nxnativeRepoPath);
    addCandidate(enginesDir);
    addCandidate(appBundleDir);
    addCandidate(path.join(os.homedir(), "NativePort", "nxnative"));
    addCandidate(
      path.join(os.homedir(), "Library", "Application Support", "nxnative_repo")
    );

    const seen = new Set<string>();
    for (const candidate of candidates) {
      if (seen.has(candidate)) continue;
      seen.add(candidate);
      if (this.isValidNxnativeDirectory(candidate)) {
        return { path: candidate, isValid: true };
      }
    }

    const fallback =
      overridePath?.trim() ||
      prefs?.nxnativeRepoPath?.trim() ||
      path.join(enginesDir, "nxnative");
    return { path: path.resolve(fallback), isValid: false };
  }

  public static async resolveNx2AndroidPath(
    nxnativePath?: string
  ): Promise<{ path: string; isValid: boolean }> {
    const prefs = await this.getPrefs();
    const cacheRoot = await CerberusPathsService.getCacheRoot(prefs);
    const nxPath = nxnativePath || (await this.resolveNxnativePath()).path;

    const enginesNx2Android = path.join(cacheRoot, "Engines", "nx2android");
    const userAppSupport = path.join(
      os.homedir(),
      "Library",
      "Application Support",
      "nx2android"
    );

    const candidates = [
      prefs?.nx2androidRepoPath?.trim(),
      nxPath ? path.join(nxPath, "tools", "nx2android") : null,
      enginesNx2Android,
      userAppSupport,
    ].filter((v): v is string => Boolean(v));

    for (const c of candidates) {
      const resolved = path.resolve(c);
      if (this.isValidNx2AndroidDirectory(resolved)) {
        return { path: resolved, isValid: true };
      }
    }

    const preferredTarget =
      prefs?.nx2androidRepoPath?.trim() ||
      (nxPath && fs.existsSync(nxPath)
        ? path.join(nxPath, "tools", "nx2android")
        : enginesNx2Android);
    return { path: path.resolve(preferredTarget), isValid: false };
  }

  public static getDefaultAppSupportDirectory(
    cacheRoot?: string | null
  ): string {
    const root = CerberusPathsService.getCacheRootSync(cacheRoot);
    return path.join(root, "AppSupport");
  }

  public static async getAppSupportDirectory(): Promise<string> {
    const prefs = await this.getPrefs();
    const custom = prefs?.nxAppSupportFolder?.trim();
    const cacheRoot = await CerberusPathsService.getCacheRoot(prefs);
    const target = custom
      ? path.resolve(custom)
      : this.getDefaultAppSupportDirectory(cacheRoot);
    fs.mkdirSync(target, { recursive: true });
    return target;
  }

  public static getDefaultNx2AndroidHomeDirectory(
    cacheRoot?: string | null
  ): string {
    const root = CerberusPathsService.getCacheRootSync(cacheRoot);
    return path.join(root, "nx2android");
  }

  public static async getNx2AndroidHomeDirectory(): Promise<string> {
    const prefs = await this.getPrefs();
    const custom = prefs?.nx2androidHomeFolder?.trim();
    const cacheRoot = await CerberusPathsService.getCacheRoot(prefs);
    const target = custom
      ? path.resolve(custom)
      : this.getDefaultNx2AndroidHomeDirectory(cacheRoot);
    fs.mkdirSync(target, { recursive: true });
    return target;
  }

  public static async getArtworkSearchDirectories(): Promise<string[]> {
    const appSupport = await this.getAppSupportDirectory();
    const nxRepo = await this.resolveNxnativePath();
    const cacheRoot = await CerberusPathsService.getCacheRoot();
    const candidates = [
      appSupport,
      path.join(cacheRoot, "AppSupport"),
      path.join(nxRepo.path, "docs", "images"),
    ];
    const seen = new Set<string>();
    const results: string[] = [];
    for (const candidate of candidates) {
      const resolved = path.resolve(candidate);
      if (seen.has(resolved)) continue;
      seen.add(resolved);
      if (fs.existsSync(resolved)) {
        results.push(resolved);
      }
    }
    return results;
  }

  public static getDefaultOutputDirectory(cacheRoot?: string | null): string {
    const root = CerberusPathsService.getCacheRootSync(cacheRoot);
    return path.join(root, "Ports");
  }

  public static async getOutputDirectory(): Promise<string> {
    const prefs = await this.getPrefs();
    const custom = prefs?.nxPortedOutputFolder?.trim();
    if (custom && fs.existsSync(custom)) {
      return path.resolve(custom);
    }

    const cacheRoot = await CerberusPathsService.getCacheRoot(prefs);
    const target = custom
      ? path.resolve(custom)
      : this.getDefaultOutputDirectory(cacheRoot);
    fs.mkdirSync(target, { recursive: true });
    return target;
  }

  public static getDefaultStagingDirectory(cacheRoot?: string | null): string {
    const root = CerberusPathsService.getCacheRootSync(cacheRoot);
    return path.join(root, "Staging");
  }

  public static async getStagingDirectory(): Promise<string> {
    const prefs = await this.getPrefs();
    const custom = prefs?.nxStagingFolder?.trim();
    const cacheRoot = await CerberusPathsService.getCacheRoot(prefs);
    const target = custom
      ? path.resolve(custom)
      : this.getDefaultStagingDirectory(cacheRoot);
    fs.mkdirSync(target, { recursive: true });
    return target;
  }

  public static async getTempDirectory(stagingDir?: string): Promise<string> {
    const dir = stagingDir?.trim()
      ? path.join(path.resolve(stagingDir), ".tmp")
      : path.join(await CerberusPathsService.getCacheRoot(), "Temp");
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  public static getCachesDirectory(cacheRoot?: string | null): string {
    const root = CerberusPathsService.getCacheRootSync(cacheRoot);
    const dir = path.join(root, "Caches", "nxnative");
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  public static async getNativeCacheDirectory(): Promise<string> {
    const root = await CerberusPathsService.getCacheRoot();
    const dir = path.join(root, "Caches", "nxnative");
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  public static getICloudRootDirectory(): string {
    return path.join(
      os.homedir(),
      "Library",
      "Mobile Documents",
      "com~apple~CloudDocs",
      "nxnative_launcher"
    );
  }
}
