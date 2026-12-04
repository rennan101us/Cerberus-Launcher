import fs from "node:fs/promises";
import path from "node:path";
import { EpicIntegrationError, validateLegendarySession, validateLegendaryVersion } from "../auth-protocol.js";
import type { EpicSessionBundle } from "../store";
import { getEpicTemporaryRoot, executeLegendaryCommand, EPIC_LEGENDARY_API_TIMEOUT_SECONDS, EPIC_LEGENDARY_PROCESS_TIMEOUT_MS, EPIC_LEGENDARY_MAX_OUTPUT_BYTES, LegendaryProcessCleanupError, EPIC_SESSION_MAX_FILE_BYTES } from "./legendary-auth-part-1";
import type { EpicSessionRunner } from "./legendary-auth-part-1";

export class LegendaryAuthRunner implements EpicSessionRunner {
  private pendingTermination?: () => Promise<void>;
  private constructor(
    private readonly binaryPath: string,
    private readonly directory: string,
    private readonly signal: AbortSignal
  ) {}

  public static async create(
    binaryPath: string,
    userDataPath: string,
    signal: AbortSignal
  ) {
    if (signal.aborted) throw new EpicIntegrationError("operation-cancelled");
    const root = getEpicTemporaryRoot(userDataPath);
    let directory: string | undefined;
    try {
      await fs.mkdir(root, { recursive: true, mode: 0o700 });
      await fs.chmod(root, 0o700);
      directory = await fs.mkdtemp(path.join(root, "operation-"));
      await fs.chmod(directory, 0o700);
      await fs.writeFile(
        path.join(directory, "config.ini"),
        "[Legendary]\ndisable_update_check = true\ndisable_update_notice = true\ndisable_auto_aliasing = true\n",
        { mode: 0o600 }
      );
      if (signal.aborted) throw new EpicIntegrationError("operation-cancelled");
      return new LegendaryAuthRunner(binaryPath, directory, signal);
    } catch {
      if (directory) {
        try {
          await fs.rm(directory, { recursive: true, force: true });
        } catch {
          /* Crash recovery retries this restricted directory. */
        }
      }
      throw new EpicIntegrationError(
        signal.aborted ? "operation-cancelled" : "persistence-failed"
      );
    }
  }

  private async run(args: string[]) {
    if (this.signal.aborted)
      throw new EpicIntegrationError("operation-cancelled");
    try {
      const output = await executeLegendaryCommand(
        this.binaryPath,
        ["--api-timeout", String(EPIC_LEGENDARY_API_TIMEOUT_SECONDS), ...args],
        {
          shell: false,
          timeout: EPIC_LEGENDARY_PROCESS_TIMEOUT_MS,
          windowsHide: true,
          maxBuffer: EPIC_LEGENDARY_MAX_OUTPUT_BYTES,
          encoding: "utf8",
          signal: this.signal,
          killSignal: "SIGKILL",
          env: { ...process.env, LEGENDARY_CONFIG_PATH: this.directory },
        }
      );
      if (this.signal.aborted)
        throw new EpicIntegrationError("operation-cancelled");
      return output;
    } catch (error) {
      if (error instanceof LegendaryProcessCleanupError) {
        this.pendingTermination = error.retry;
        throw new EpicIntegrationError("cleanup-failed");
      }
      if (error instanceof EpicIntegrationError) throw error;
      throw new EpicIntegrationError(
        this.signal.aborted ? "operation-cancelled" : "auth-failed"
      );
    }
  }

  public async authenticate(code: string) {
    // Never restore an old user.json into an authentication attempt.
    try {
      await fs.access(path.join(this.directory, "user.json"));
      throw new EpicIntegrationError("auth-failed");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    await this.run(["auth", "--code", code]);
    return this.readBundle();
  }

  private async readJson(name: string) {
    try {
      const file = path.join(this.directory, name);
      const stat = await fs.lstat(file);
      if (
        !stat.isFile() ||
        stat.isSymbolicLink() ||
        stat.size > EPIC_SESSION_MAX_FILE_BYTES
      ) {
        throw new Error("invalid-file");
      }
      await fs.chmod(file, 0o600);
      return JSON.parse(await fs.readFile(file, "utf8")) as unknown;
    } catch {
      throw new EpicIntegrationError("auth-failed");
    }
  }

  private async readBundle(): Promise<EpicSessionBundle> {
    if (this.signal.aborted)
      throw new EpicIntegrationError("operation-cancelled");
    return {
      user: validateLegendarySession(await this.readJson("user.json")),
      version: validateLegendaryVersion(await this.readJson("version.json")),
    };
  }

  public async cleanup() {
    try {
      await this.pendingTermination?.();
      this.pendingTermination = undefined;
      await fs.rm(this.directory, { recursive: true, force: true });
    } catch {
      throw new EpicIntegrationError("cleanup-failed");
    }
  }
}
