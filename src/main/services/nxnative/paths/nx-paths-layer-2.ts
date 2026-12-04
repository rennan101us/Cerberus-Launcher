import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { NxPathsServiceLayer1 } from "./nx-paths-layer-1";
import type { PythonRuntimeInfo } from "./nx-paths-shared";

export class NxPathsServiceLayer2 extends NxPathsServiceLayer1 {
  public static isICloudDriveAvailable(): boolean {
    const docs = path.join(
      os.homedir(),
      "Library",
      "Mobile Documents",
      "com~apple~CloudDocs"
    );
    return fs.existsSync(docs);
  }

  public static getAugmentedPath(
    nxnativeDir?: string | null,
    pythonPath?: string | null,
    nx2aHome?: string | null
  ): string {
    const extra: string[] = [];
    if (nxnativeDir) {
      const bundledToolsBin = path.join(
        nxnativeDir,
        "gui",
        "Resources",
        "tools",
        "bin"
      );
      if (fs.existsSync(bundledToolsBin)) extra.push(bundledToolsBin);
    }
    if (pythonPath) {
      extra.push(path.dirname(pythonPath));
    }
    if (nx2aHome) {
      extra.push(path.join(nx2aHome, "toolchains", "platform-tools"));
    }
    extra.push(
      "/opt/homebrew/bin",
      "/usr/local/bin",
      "/usr/bin",
      "/bin",
      "/usr/sbin",
      "/sbin",
      path.join(
        os.homedir(),
        "Library",
        "Application Support",
        "nx2android",
        "toolchains",
        "platform-tools"
      )
    );
    const current = process.env.PATH || "";
    const deduped = [...new Set(extra.filter(Boolean))];
    return [...deduped, current].filter(Boolean).join(":");
  }

  public static getBundledPythonEnv(options: {
    pythonPath?: string | null;
    nxnativeDir?: string | null;
    stagingDir: string;
    nx2aHome: string;
    cacheRoot: string;
  }): NodeJS.ProcessEnv {
    const tempDir = path.join(options.stagingDir, ".tmp");
    fs.mkdirSync(tempDir, { recursive: true });
    const cachesRoot = path.join(options.cacheRoot, "Caches");
    fs.mkdirSync(cachesRoot, { recursive: true });

    const cpus = Math.max(1, os.cpus().length || 8);

    return {
      ...process.env,
      PATH: this.getAugmentedPath(
        options.nxnativeDir,
        options.pythonPath,
        options.nx2aHome
      ),
      PYTHONNOUSERSITE: "1",
      PYTHONDONTWRITEBYTECODE: "1",
      PYTHONUNBUFFERED: "1",
      LC_ALL: "en_US.UTF-8",
      LANG: "en_US.UTF-8",
      NX2A_HOME: options.nx2aHome,
      TMPDIR: tempDir,
      XDG_CACHE_HOME: cachesRoot,
      J: String(cpus),
    };
  }

  public static findBestPython(nxnativeDir?: string | null): PythonRuntimeInfo {
    const home = os.homedir();
    const candidates = [
      nxnativeDir
        ? path.join(nxnativeDir, "gui", "Resources", "python", "bin", "python3")
        : null,
      path.join(home, ".pyenv", "shims", "python3"),
      "/opt/homebrew/bin/python3.13",
      "/opt/homebrew/opt/python@3.13/libexec/bin/python3",
      "/opt/homebrew/bin/python3.14",
      "/opt/homebrew/bin/python3.12",
      "/usr/local/bin/python3.13",
      "/usr/local/bin/python3.14",
      "/usr/local/bin/python3.12",
      "/Library/Frameworks/Python.framework/Versions/3.13/bin/python3",
      "/opt/homebrew/bin/python3",
      "/usr/local/bin/python3",
      "/usr/bin/python3",
    ].filter((v): v is string => Boolean(v));

    let fallbackStable: PythonRuntimeInfo | null = null;
    let experimental: PythonRuntimeInfo | null = null;

    for (const candidate of candidates) {
      if (!fs.existsSync(candidate)) continue;
      try {
        const probeEnv = {
          ...process.env,
          PYTHONDONTWRITEBYTECODE: "1",
          PYTHONNOUSERSITE: "1",
        };
        const verStr = execFileSync(
          candidate,
          [
            "-B",
            "-c",
            "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}')",
          ],
          {
            timeout: 3000,
            encoding: "utf8",
            env: probeEnv,
          }
        ).trim();

        const parts = verStr.split(".").map((n) => Number.parseInt(n, 10));
        const major = parts[0] || 0;
        const minor = parts[1] || 0;

        let hasModules = false;
        let hasAndroidModules = false;
        try {
          const modOut = execFileSync(
            candidate,
            [
              "-B",
              "-c",
              "import lz4.block, capstone, fontTools, zbic, Crypto, backports.zstd; print('CORE_OK')",
            ],
            { timeout: 3000, encoding: "utf8", env: probeEnv }
          );
          hasModules = modOut.includes("CORE_OK");
        } catch {
          try {
            const fallbackOut = execFileSync(
              candidate,
              [
                "-B",
                "-c",
                "import lz4.block, capstone, fontTools, zbic; print('OK')",
              ],
              { timeout: 3000, encoding: "utf8", env: probeEnv }
            );
            hasModules = fallbackOut.includes("OK");
          } catch {
            hasModules = false;
          }
        }

        try {
          const androidOut = execFileSync(
            candidate,
            ["-B", "-c", "import PIL, yaml; print('ANDROID_OK')"],
            { timeout: 3000, encoding: "utf8", env: probeEnv }
          );
          hasAndroidModules = androidOut.includes("ANDROID_OK");
        } catch {
          hasAndroidModules = false;
        }

        if (major === 3 && minor >= 12 && minor <= 14) {
          const info: PythonRuntimeInfo = {
            path: candidate,
            version: `Python ${verStr}`,
            isSufficient: hasModules,
            hasAndroidModules,
            isStable: true,
            isExperimental: false,
          };
          if (hasModules && hasAndroidModules) return info;
          if (
            !fallbackStable ||
            (info.isSufficient && !fallbackStable.isSufficient)
          ) {
            fallbackStable = info;
          }
        } else if (major === 3 && minor >= 15 && !experimental) {
          experimental = {
            path: candidate,
            version: `Python ${verStr}`,
            isSufficient: hasModules,
            hasAndroidModules,
            isStable: false,
            isExperimental: true,
          };
        }
      } catch {
        continue;
      }
    }

    if (fallbackStable) return fallbackStable;
    if (experimental) return experimental;

    return {
      path: null,
      version: "Not Found",
      isSufficient: false,
      hasAndroidModules: false,
      isStable: false,
      isExperimental: false,
    };
  }
}
