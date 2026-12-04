import fs from "node:fs/promises";
import path from "node:path";
import { logger } from "../../logger";
import { EpicSaveFailure, sameEpicRemoteSaveManifest, type EpicRemoteSaveManifest } from "../cloud-save-protocol.js";
import { inspectEpicSaveFiles } from "../cloud-save-files.js";
import { EpicCloudSaveServiceLayer3 } from "./cloud-saves-layer-3";
import type { EpicSaveSession } from "./cloud-saves-shared";

export class EpicCloudSaveServiceLayer4 extends EpicCloudSaveServiceLayer3 {
  protected async remoteMatchesLocal(
    session: EpicSaveSession,
    signal: AbortSignal,
    workspace: string,
    remote: EpicRemoteSaveManifest,
    localDigest: string
  ) {
    const temporary = await fs.mkdtemp(path.join(workspace, "save-transfer-"));
    try {
      const staging = path.join(temporary, "staging");
      await fs.mkdir(staging, { mode: 0o700 });
      await this.assertStopped(session);
      this.publish(session, { phase: "downloading" });
      await this.transfer(session, signal, staging, "download");
      const incoming = await inspectEpicSaveFiles(
        staging,
        session.metadata,
        signal
      );
      if (incoming.digest !== localDigest) return false;
      if (
        !sameEpicRemoteSaveManifest(
          await this.listRemote(session, signal),
          remote
        )
      )
        return false;
      const local = await inspectEpicSaveFiles(
        session.savePath!,
        session.metadata,
        signal
      );
      if (local.digest !== localDigest) return false;
      await this.assertStopped(session);
      return true;
    } catch (error) {
      this.assertCurrent(session, signal);
      if (
        error instanceof EpicSaveFailure &&
        (error.code === "operation-cancelled" ||
          error.code === "game-running" ||
          error.code === "installation-incomplete")
      )
        throw error;
      // A failed comparison falls back to asking the user.
      logger.warn("Epic save comparison failed; reporting a conflict", error);
      return false;
    } finally {
      await fs.rm(temporary, { recursive: true, force: true });
    }
  }
}
