import type { EpicSyncState, EpicSyncTrigger } from "../../../types/epic-integration.types";
import { EPIC_SYNC_TIMEOUT_MS } from "./constants.js";
import { EpicIntegrationError } from "./auth-protocol.js";
import { EpicSyncOrchestratorLayer2 } from "./sync-orchestrator-parts/sync-orchestrator-layer-2";
import type { Operation } from "./sync-orchestrator-parts/sync-orchestrator-shared";
export * from "./sync-orchestrator-parts/sync-orchestrator-shared";

export class EpicSyncOrchestrator extends EpicSyncOrchestratorLayer2 {
  protected async prepare(connectionId: string, trigger: EpicSyncTrigger) {
    const context = await this.deps.capture();
    this.assert(context);
    if (context.connection.connectionId !== connectionId)
      throw new EpicIntegrationError("stale-connection");
    if (this.operation) {
      if (this.deps.current(this.operation.context)) return this.getState();
      await this.abortAndWait();
      this.assert(context);
    }
    const operation: Operation = {
      context,
      trigger,
      controller: new AbortController(),
      id: null,
      task: Promise.resolve(),
    };
    this.operation = operation;
    this.publish(operation, "starting");
    operation.task = this.execute(operation);
    return this.getState();
  }

  start(
    connectionId: string,
    trigger: EpicSyncTrigger = "MANUAL"
  ): Promise<EpicSyncState> {
    if (this.preparing !== null)
      return this.preparing.then(() => this.start(connectionId, trigger));
    this.preparing = this.prepare(connectionId, trigger).finally(() => {
      this.preparing = null;
    });
    return this.preparing;
  }

  async cancel(connectionId: string) {
    if (this.operation) {
      if (this.operation.context.connection.connectionId !== connectionId)
        throw new EpicIntegrationError("stale-connection");
      this.operation.controller.abort();
      this.state = { ...this.state, status: "cancelling" };
      this.deps.emit(this.getState());
      await this.operation.task;
      return;
    }
    const context = await this.deps.capture();
    if (context.connection.connectionId !== connectionId)
      throw new EpicIntegrationError("stale-connection");
    const run = context.connection.latestSyncRun;
    if (run?.status === "PENDING") {
      await this.deps.cancel(
        context,
        run.id,
        AbortSignal.timeout(EPIC_SYNC_TIMEOUT_MS)
      );
      this.assert(context);
      await this.deps.saveJournal(context, null);
    }
    this.state = { status: "idle", hydraUserId: context.auth.userId };
    this.deps.emit(this.getState());
  }
}
