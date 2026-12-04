import { commonRedistPath } from "@main/constants";
import axios from "axios";
import fs from "node:fs";
import cp from "node:child_process";
import path from "node:path";
import { logger } from "../logger";
import { WindowManager } from "../window-manager";
import { SystemPath } from "../system-path";
import type { RedistCheck } from "./common-redist-manager-shared";

export class CommonRedistManagerLayer1 {
  protected static readonly redistributables = [
    "dotNetFx40_Full_setup.exe",
    "directx_Jun2010_redist.exe",
    "oalinst.exe",
    "install.bat",
    "xnafx40_redist.msi",
    "VisualCppRedist_AIO_x86_x64.exe",
  ];

  protected static readonly installationTimeout = 1000 * 60 * 5;

  protected static readonly installationLog = path.join(
    SystemPath.getPath("temp"),
    "common_redist_install.log"
  );

  protected static readonly system32Path = process.env.SystemRoot
    ? path.join(process.env.SystemRoot, "System32")
    : "C:\\Windows\\System32";

  protected static readonly systemChecks: RedistCheck[] = [
    {
      name: "Visual C++ Runtime",
      check: () => {
        // Check for VS 2015-2022 runtime DLLs
        const vcRuntime140 = path.join(
          this.system32Path,
          "vcruntime140.dll"
        );
        const msvcp140 = path.join(
          this.system32Path,
          "msvcp140.dll"
        );
        return fs.existsSync(vcRuntime140) && fs.existsSync(msvcp140);
      },
    },
    {
      name: "DirectX June 2010",
      check: () => {
        // Check for DirectX June 2010 DLLs
        const d3dx9_43 = path.join(
          this.system32Path,
          "d3dx9_43.dll"
        );
        return fs.existsSync(d3dx9_43);
      },
    },
    {
      name: "OpenAL",
      check: () => {
        const openAL = path.join(
          this.system32Path,
          "OpenAL32.dll"
        );
        return fs.existsSync(openAL);
      },
    },
    {
      name: ".NET Framework 4.0",
      check: () => {
        // Check for .NET 4.x runtime
        const dotNetPath = path.join(
          process.env.SystemRoot || "C:\\Windows",
          "Microsoft.NET",
          "Framework",
          "v4.0.30319",
          "clr.dll"
        );
        return fs.existsSync(dotNetPath);
      },
    },
    {
      name: "XNA Framework 4.0",
      check: () => {
        // XNA Framework installs to GAC - check for the assembly folder
        const windowsDir = process.env.SystemRoot || "C:\\Windows";
        const xnaGacPath = path.join(
          windowsDir,
          "Microsoft.NET",
          "assembly",
          "GAC_32",
          "Microsoft.Xna.Framework"
        );
        const xnaGacPath64 = path.join(
          windowsDir,
          "Microsoft.NET",
          "assembly",
          "GAC_MSIL",
          "Microsoft.Xna.Framework"
        );
        // XNA is rare - most modern games don't need it
        // Consider it installed if either GAC path exists
        return fs.existsSync(xnaGacPath) || fs.existsSync(xnaGacPath64);
      },
    },
  ];

  public static async installCommonRedist() {
    const abortController = new AbortController();
    const timeout = setTimeout(() => {
      abortController.abort();
      logger.error("Installation timed out");

      WindowManager.mainWindow?.webContents.send("common-redist-progress", {
        log: "Installation timed out",
        complete: false,
      });
    }, this.installationTimeout);

    const installationCompleteMessage = "Installation complete";

    if (!fs.existsSync(this.installationLog)) {
      await fs.promises.writeFile(this.installationLog, "");
    }

    fs.watch(this.installationLog, { signal: abortController.signal }, () => {
      fs.readFile(this.installationLog, "utf-8", (err, data) => {
        if (err) return logger.error("Error reading log file:", err);

        logger.log("Redist log file updated:", data);

        const tail = data.split("\n").at(-2)?.trim();

        if (tail?.includes(installationCompleteMessage)) {
          clearTimeout(timeout);
          if (!abortController.signal.aborted) {
            abortController.abort();
          }
        }

        WindowManager.mainWindow?.webContents.send("common-redist-progress", {
          log: tail,
          complete: tail?.includes(installationCompleteMessage),
        });
      });
    });

    cp.exec(
      path.join(commonRedistPath, "install.bat"),
      {
        windowsHide: true,
      },
      (error) => {
        if (error) {
          logger.error("Failed to run install.bat", error);
        }
      }
    );
  }

  public static async canInstallCommonRedist() {
    const missingFiles: string[] = [];

    for (const redist of this.redistributables) {
      const filePath = path.join(commonRedistPath, redist);
      const exists = fs.existsSync(filePath);

      if (!exists) {
        missingFiles.push(redist);
      }
    }

    if (missingFiles.length > 0) {
      logger.log("Missing redistributable installer files:", missingFiles);
      logger.log("CommonRedist path:", commonRedistPath);
      return false;
    }

    logger.log("All redistributable installer files present");
    return true;
  }

  public static checkSystemRedistributables(): {
    allInstalled: boolean;
    missing: string[];
  } {
    const missing: string[] = [];

    for (const redistCheck of this.systemChecks) {
      try {
        const isInstalled = redistCheck.check();
        if (!isInstalled) {
          missing.push(redistCheck.name);
        }
        logger.log(
          `System check: ${redistCheck.name} - ${isInstalled ? "installed" : "MISSING"}`
        );
      } catch (error) {
        logger.error(`Error checking ${redistCheck.name}:`, error);
        missing.push(redistCheck.name);
      }
    }

    const allInstalled = missing.length === 0;

    if (allInstalled) {
      logger.log("All system redistributables are installed");
    } else {
      logger.log("Missing system redistributables:", missing);
    }

    return { allInstalled, missing };
  }

  public static async downloadCommonRedist() {
    logger.log("Starting download of redistributables to:", commonRedistPath);

    if (!fs.existsSync(commonRedistPath)) {
      await fs.promises.mkdir(commonRedistPath, { recursive: true });
      logger.log("Created CommonRedist directory");
    }

    for (const redist of this.redistributables) {
      const filePath = path.join(commonRedistPath, redist);

      if (fs.existsSync(filePath) && redist !== "install.bat") {
        logger.log(`Skipping ${redist} - already exists`);
        continue;
      }

      logger.log(`Downloading ${redist}...`);

      const response = await axios.get(
        `https://github.com/hydralauncher/hydra-common-redist/raw/refs/heads/main/${redist}`,
        {
          responseType: "arraybuffer",
        }
      );

      await fs.promises.writeFile(filePath, response.data);
      logger.log(`Downloaded ${redist} successfully`);
    }

    logger.log("All redistributables downloaded");
  }
}
