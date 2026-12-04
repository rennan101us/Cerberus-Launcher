import { AppLogHub } from "@main/services/app-log-hub";
import { NxBuildServiceLayer3 } from "./build/nx-build-layer-3";
export * from "./build/nx-build-shared";

export class NxBuildService extends NxBuildServiceLayer3 {
  public static cancelBuild(): boolean {
    if (!this.activeProcess) return false;
    this.isCancelled = true;
    AppLogHub.warn("build", "Cancelando processo de port em andamento...");
    this.activeProcess.kill("SIGTERM");
    return true;
  }
}
