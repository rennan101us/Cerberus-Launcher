import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import type { NxDependencyStatus, NxInstallerProgressEvent, NxTargetPlatform } from "@types";
import { WindowManager } from "@main/services/window-manager";
import { AppLogHub } from "@main/services/app-log-hub";
import { NxPathsService } from "../nx-paths";
import { DEPENDENCY_DEFS } from "./nx-toolchain-shared";

export class NxToolchainServiceLayer1 {
  protected static isBusy = false;

  protected static prereqsCache: {
    at: number;
    list: NxDependencyStatus[];
  } | null = null;

  public static invalidateCache(): void {
    this.prereqsCache = null;
  }

  public static checkPrerequisites(force = false): NxDependencyStatus[] {
    if (
      !force &&
      this.prereqsCache &&
      Date.now() - this.prereqsCache.at < 60_000
    ) {
      return this.prereqsCache.list;
    }

    const list = DEPENDENCY_DEFS.map((def) => {
      const res = def.check();
      return {
        id: def.id,
        name: def.name,
        isAvailable: res.isAvailable,
        details: res.details,
        recommendation: def.recommendation,
        isProtected: def.isProtected,
        downloadSizeBadge: def.downloadSizeBadge,
        installedSizeBadge: def.installedSizeBadge,
        category: def.category,
      };
    });
    this.prereqsCache = { at: Date.now(), list };
    return list;
  }

  public static getMissingForPlatform(
    platform: NxTargetPlatform,
    force = false
  ): NxDependencyStatus[] {
    const all = this.checkPrerequisites(force);
    return all.filter((dep) => {
      if (dep.isAvailable) return false;
      if (dep.category === "core") return true;
      if (dep.category === "apple") {
        return platform === "macApp" || platform === "ios";
      }
      if (dep.category === "ios") return platform === "ios";
      if (dep.category === "android") return platform === "android";
      return false;
    });
  }

  protected static emitProgress(ev: NxInstallerProgressEvent): void {
    try {
      WindowManager.sendToAppWindows("on-nx-installer-progress", ev);
    } catch {
      // ignore
    }
  }

  protected static async getShellContextEnv(): Promise<Record<string, string>> {
    const [pythonInfo, nx2aHome, tempDir] = await Promise.all([
      NxPathsService.findBestPython(),
      NxPathsService.getNx2AndroidHomeDirectory(),
      NxPathsService.getTempDirectory(),
    ]);
    return {
      CERBERUS_PYTHON_BIN: pythonInfo.path || "",
      NX2A_HOME: nx2aHome,
      CERBERUS_TEMP_DIR: tempDir,
    };
  }

  protected static runShellCommand(
    command: string,
    onLine: (line: string) => void,
    extraEnv?: Record<string, string>
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const tempDir = extraEnv?.CERBERUS_TEMP_DIR || os.tmpdir();
      fs.mkdirSync(tempDir, { recursive: true });
      const askPassPath = path.join(
        tempDir,
        `cerberus_nx_askpass_${Date.now()}.sh`
      );
      const askPassContent = `#!/bin/bash
exec osascript -e 'display dialog "Cerberus requer privilégios de administrador para instalar dependências de compilação.\\n\\nDigite sua senha do macOS:" default answer "" with hidden answer with icon caution with title "Cerberus"' -e 'text returned of result'
`;
      try {
        fs.writeFileSync(askPassPath, askPassContent, { mode: 0o755 });
      } catch {
        // ignore
      }

      const child = spawn("/bin/zsh", ["-l", "-c", command], {
        env: {
          ...process.env,
          PATH: NxPathsService.getAugmentedPath(),
          SUDO_ASKPASS: askPassPath,
          ...extraEnv,
        },
        stdio: ["ignore", "pipe", "pipe"],
      });

      let captured = "";
      const handle = (buf: Buffer) => {
        const text = buf.toString("utf8");
        captured += text;
        for (const l of text.split(/\r?\n/)) {
          const t = l.trim();
          if (t) onLine(t);
        }
      };
      child.stdout.on("data", handle);
      child.stderr.on("data", handle);
      const cleanup = () => {
        try {
          if (fs.existsSync(askPassPath)) fs.unlinkSync(askPassPath);
        } catch {
          // ignore
        }
      };
      child.on("close", (code) => {
        cleanup();
        const ok =
          code === 0 ||
          (command.includes("xcode-select") &&
            (captured.includes("install requested") ||
              captured.includes("already installed")));
        resolve(ok);
      });
      child.on("error", () => {
        cleanup();
        resolve(false);
      });
    });
  }

  public static async runDependencyAction(
    action: "install" | "repair" | "uninstall",
    dependencyId: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (this.isBusy) {
      return {
        ok: false,
        error: "Já existe uma operação de dependência em andamento.",
      };
    }
    const def = DEPENDENCY_DEFS.find((d) => d.id === dependencyId);
    if (!def) return { ok: false, error: "Dependência desconhecida." };
    if (action === "uninstall" && (def.isProtected || !def.uninstallCommand)) {
      return {
        ok: false,
        error: `${def.name} é uma ferramenta essencial do sistema e não pode ser removida.`,
      };
    }

    const cmd =
      action === "install"
        ? def.installCommand
        : action === "repair"
          ? def.repairCommand
          : def.uninstallCommand!;

    this.isBusy = true;
    this.emitProgress({
      action,
      dependencyId,
      itemName: def.name,
      phase: "start",
    });
    AppLogHub.step("installer", `==> ${action.toUpperCase()}: ${def.name}`);

    try {
      const shellEnv = await this.getShellContextEnv();
      const ok = await this.runShellCommand(
        cmd,
        (line) => {
          AppLogHub.info("installer", line);
          this.emitProgress({
            action,
            dependencyId,
            itemName: def.name,
            phase: "output",
            line,
          });
        },
        shellEnv
      );

      AppLogHub.append(
        ok ? "success" : "error",
        "installer",
        ok ? `[OK] ${def.name} concluído.` : `[FAIL] Falha em ${def.name}.`
      );
      this.emitProgress({
        action,
        dependencyId,
        itemName: def.name,
        phase: "complete",
        success: ok,
      });
      this.invalidateCache();
      return { ok };
    } finally {
      this.isBusy = false;
    }
  }
}
