import { execFile } from "node:child_process";
import os from "node:os";
import { promisify } from "node:util";
import { logger } from "@main/services/logger";

const execFileAsync = promisify(execFile);

const AWDL_WATCHDOG_INTERVAL_MS = 8000;

export interface AwdlGuardStatus {
  supported: boolean;
  active: boolean;
  passwordlessReady: boolean;
  interfaceUp: boolean | null;
  sudoersSnippet: string;
}

/**
 * macOS Anti-Lag Guard for Cloud Streaming (GeForce NOW).
 *
 * Inspired by:
 * - ComicBit/Geforce-Now-Mac-stutter-free-Launcher
 * - jknofe/geforce-now-anti-lag
 * - sjparkinson/geforcenow-awdl0
 *
 * Disables the `awdl0` (Apple Wireless Direct Link) interface while streaming
 * to prevent Wi-Fi channel-hopping latency spikes/stutter, re-applies `down`
 * periodically if macOS re-enables it during gameplay, and restores `up` on exit.
 */
class MacOsAwdlGuardImpl {
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private isGuardActive = false;
  private activeSessionRefs = 0;

  public getSudoersSnippet(): string {
    const username = os.userInfo().username || "YOUR_USERNAME";
    return [
      "# Allow Cerberus Launcher to toggle awdl0 for stutter-free GeForce NOW",
      `${username} ALL=(ALL) NOPASSWD: /sbin/ifconfig awdl0 down`,
      `${username} ALL=(ALL) NOPASSWD: /sbin/ifconfig awdl0 up`,
    ].join("\n");
  }

  public async isAwdlUp(): Promise<boolean | null> {
    if (process.platform !== "darwin") return null;
    try {
      const { stdout } = await execFileAsync("/sbin/ifconfig", ["awdl0"], {
        timeout: 2000,
      });
      return /\bUP\b/.test(stdout);
    } catch {
      return null;
    }
  }

  public async checkPasswordlessReady(): Promise<boolean> {
    if (process.platform !== "darwin") return false;
    try {
      const { stdout } = await execFileAsync("/usr/bin/sudo", ["-n", "-l"], {
        timeout: 2500,
      });
      return (
        stdout.includes("/sbin/ifconfig awdl0 down") &&
        stdout.includes("/sbin/ifconfig awdl0 up")
      );
    } catch {
      return false;
    }
  }

  public async getStatus(): Promise<AwdlGuardStatus> {
    if (process.platform !== "darwin") {
      return {
        supported: false,
        active: false,
        passwordlessReady: false,
        interfaceUp: null,
        sudoersSnippet: "",
      };
    }

    const [passwordlessReady, interfaceUp] = await Promise.all([
      this.checkPasswordlessReady(),
      this.isAwdlUp(),
    ]);

    return {
      supported: true,
      active: this.isGuardActive,
      passwordlessReady,
      interfaceUp,
      sudoersSnippet: this.getSudoersSnippet(),
    };
  }

  private async runIfconfig(state: "down" | "up"): Promise<boolean> {
    if (process.platform !== "darwin") return false;
    try {
      await execFileAsync(
        "/usr/bin/sudo",
        ["-n", "/sbin/ifconfig", "awdl0", state],
        { timeout: 3000 }
      );
      return true;
    } catch {
      return false;
    }
  }

  public async acquire(): Promise<boolean> {
    if (process.platform !== "darwin") return false;
    this.activeSessionRefs += 1;

    if (this.isGuardActive) {
      return true;
    }

    const ok = await this.runIfconfig("down");
    if (!ok) {
      logger.info(
        "[AwdlGuard] Passwordless sudo for awdl0 not configured; skipping automatic awdl0 disable."
      );
      return false;
    }

    this.isGuardActive = true;
    logger.info("[AwdlGuard] Disabled awdl0 for stutter-free GeForce NOW streaming.");

    if (!this.watchdogTimer) {
      this.watchdogTimer = setInterval(() => {
        if (!this.isGuardActive) return;
        void this.isAwdlUp().then((isUp) => {
          if (isUp && this.isGuardActive) {
            void this.runIfconfig("down");
          }
        });
      }, AWDL_WATCHDOG_INTERVAL_MS);
    }

    return true;
  }

  public async release(): Promise<void> {
    if (process.platform !== "darwin") return;
    this.activeSessionRefs = Math.max(0, this.activeSessionRefs - 1);
    if (this.activeSessionRefs > 0) return;

    await this.forceRestore();
  }

  public async forceRestore(): Promise<void> {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }

    const wasActive = this.isGuardActive;
    this.isGuardActive = false;
    this.activeSessionRefs = 0;

    if (wasActive && process.platform === "darwin") {
      const ok = await this.runIfconfig("up");
      logger.info(
        `[AwdlGuard] Restored awdl0 interface (${ok ? "ok" : "skipped"}).`
      );
    }
  }
}

export const MacOsAwdlGuard = new MacOsAwdlGuardImpl();
