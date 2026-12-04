import type { EpicSyncState } from "../../../../types/epic-integration.types";
import { EPIC_RECONCILE_INTERVAL_MS } from "../constants.js";
import { EpicIntegrationError } from "../auth-protocol.js";
import { epicWait } from "../source-retry.js";
import type { EpicSyncContext, EpicSyncDependencies, Operation } from "./sync-orchestrator-shared";

export class EpicSyncOrchestratorLayer1 {
  protected operation: Operation | null = null;

  protected state: EpicSyncState = { status: "idle", hydraUserId: null };

  protected preparing: Promise<EpicSyncState> | null = null;

  constructor(protected readonly deps: EpicSyncDependencies) {}

  getState() {
    return { ...this.state };
  }

  resetState(hydraUserId: string | null) {
    if (this.operation) return;
    this.state = { status: "idle", hydraUserId };
    this.deps.emit(this.getState());
  }

  async wait() {
    await this.operation?.task;
  }

  protected assert(context: EpicSyncContext) {
    if (!this.deps.current(context))
      throw new EpicIntegrationError("operation-cancelled");
  }

  protected publish(
    operation: Operation,
    phase: EpicSyncState["phase"],
    processed = 0,
    total: number | null = null
  ) {
    this.assert(operation.context);
    this.state = {
      status: operation.controller.signal.aborted ? "cancelling" : "running",
      hydraUserId: operation.context.auth.userId,
      connectionId: operation.context.connection.connectionId,
      syncRunId: operation.id,
      phase,
      processed,
      total,
    };
    this.deps.emit(this.getState());
  }

  async abortAndWait() {
    const operation = this.operation;
    operation?.controller.abort();
    await operation?.task;
  }

  protected async terminal(operation: Operation, signal: AbortSignal) {
    for (;;) {
      this.assert(operation.context);
      const run = await this.deps.run(operation.context, operation.id!, signal);
      if (run.status !== "RUNNING") return run;
      await epicWait(EPIC_RECONCILE_INTERVAL_MS, signal);
    }
  }
}
