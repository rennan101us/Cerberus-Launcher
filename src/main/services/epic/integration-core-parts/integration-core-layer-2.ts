import type { EpicConnectedConnection, EpicConnection, EpicConnectionState, EpicErrorCode, EpicOperationResult } from "../../../../types/epic-integration.types";
import { EpicIntegrationError } from "../auth-protocol.js";
import { EpicIntegrationCoreLayer1 } from "./integration-core-layer-1";
import { validateEpicConnection, hasHttpResponse, safeError } from "./integration-core-shared";
import type { EpicAuthContext, EpicConnectPayload, EpicOperation } from "./integration-core-shared";

export class EpicIntegrationCoreLayer2 extends EpicIntegrationCoreLayer1 {
  protected async queryConnection(
    context: EpicAuthContext
  ): Promise<EpicConnectionState> {
    const revision = ++this.revision;
    const controller = new AbortController();
    const isCurrent = () =>
      !controller.signal.aborted &&
      this.isCurrent(context) &&
      revision === this.revision;
    this.queries.add(controller);
    try {
      const [, remote] = await Promise.allSettled([
        this.hydrate(context, isCurrent),
        this.dependencies.get(this.requestOptions(context, controller.signal)),
      ]);
      if (!isCurrent()) return this.snapshot();
      if (remote.status === "rejected") throw remote.reason;
      const state = await this.applyRemote(
        context,
        validateEpicConnection(remote.value),
        isCurrent
      );
      return this.isCurrent(context) &&
        !controller.signal.aborted &&
        this.state === state
        ? state
        : this.snapshot();
    } catch (error) {
      if (!isCurrent()) return this.snapshot();
      this.stateContext = context;
      this.state = {
        ...this.snapshot(context),
        verification: "unconfirmed",
        error: safeError(error),
      };
      this.dependencies.emit(this.state);
      return this.state;
    } finally {
      this.queries.delete(controller);
    }
  }

  public getConnection(): Promise<EpicConnectionState> {
    const context = this.dependencies.getAuthContext();
    if (
      this.stopping ||
      !context ||
      this.dependencies.availability().reason === "unsupported-platform" ||
      this.operation?.status === "connecting" ||
      this.operation?.status === "disconnecting"
    ) {
      return Promise.resolve(this.snapshot(context));
    }
    const task = this.queryConnection(context);
    this.reads.add(task);
    void task.finally(() => this.reads.delete(task)).catch(() => undefined);
    return task;
  }

  protected async cleanupOperation(operation: EpicOperation) {
    if (operation.cleanedUp) return true;
    let cleanupFailed = false;
    try {
      await operation.window?.cleanup();
    } catch {
      cleanupFailed = true;
    }
    try {
      await operation.runner?.cleanup();
    } catch {
      cleanupFailed = true;
    }
    operation.cleanedUp = !cleanupFailed;
    return !cleanupFailed;
  }

  protected async retryCleanup() {
    await Array.from(this.cleanupRetries).reduce(
      async (previous, operation) => {
        await previous;
        if (await this.cleanupOperation(operation))
          this.cleanupRetries.delete(operation);
      },
      Promise.resolve()
    );
    return this.cleanupRetries.size === 0;
  }

  protected async finishOnce(operation: EpicOperation, error?: EpicErrorCode) {
    const cleanupFailed = !(await this.cleanupOperation(operation));
    if (cleanupFailed) this.cleanupRetries.add(operation);
    const owned = this.operation === operation;
    if (owned) this.operation = null;
    if (owned && this.isCurrent(operation.context)) {
      if (this.state) this.state.error = undefined;
      this.emit(operation.context, cleanupFailed ? "cleanup-failed" : error);
    }
    return cleanupFailed ? ("cleanup-failed" as const) : undefined;
  }

  protected async finish(operation: EpicOperation, error?: EpicErrorCode) {
    operation.finishing ??= this.finishOnce(operation, error);
    return operation.finishing;
  }

  protected async failWindow(
    operation: EpicOperation,
    error: "auth-failed" | "invalid-response"
  ): Promise<EpicOperationResult> {
    if (!this.isActive(operation))
      return { ok: false, error: "invalid-operation" };
    if (operation.status !== "awaiting-login" || operation.task !== undefined)
      return { ok: false, error: "operation-in-progress" };
    // Invalidate immediately so a late callback cannot start a process during cleanup.
    operation.cancelled = true;
    operation.controller.abort();
    operation.window?.close();
    const cleanupError = await this.finish(operation, error);
    return { ok: false, error: cleanupError ?? error };
  }

  protected async readRemote(operation: EpicOperation): Promise<EpicConnection> {
    return validateEpicConnection(
      await this.dependencies.get(
        this.requestOptions(operation.context, operation.controller.signal)
      )
    );
  }

  protected async reconcileConnect(
    operation: EpicOperation,
    accountId: string,
    error: unknown
  ): Promise<EpicConnection> {
    this.assertActive(operation);
    const cause = safeError(error);
    if (cause === "different-account" || cause === "stale-connection") {
      if (this.state) this.state.verification = "unconfirmed";
      try {
        const latest = await this.readRemote(operation);
        this.assertActive(operation);
        await this.applyRemote(operation.context, latest, () =>
          this.isActive(operation)
        );
      } catch {
        this.assertActive(operation);
      }
      // The backend rejected the candidate. Never commit it or repeat POST.
      throw new EpicIntegrationError(cause);
    }
    if (
      hasHttpResponse(error) ||
      (cause !== "network" &&
        cause !== "timeout" &&
        cause !== "invalid-response")
    )
      throw error;
    if (this.state) this.state.verification = "unconfirmed";
    // The POST may have committed before its response was lost.
    const connection = await this.readRemote(operation);
    this.assertActive(operation);
    if (!connection.connected || connection.epicAccountId !== accountId) {
      await this.applyRemote(operation.context, connection, () =>
        this.isActive(operation)
      );
      throw new EpicIntegrationError(cause);
    }
    return connection;
  }

  protected async confirmConnection(
    operation: EpicOperation,
    account: EpicConnectPayload
  ): Promise<EpicConnectedConnection> {
    let connection: EpicConnection;
    try {
      connection = validateEpicConnection(
        await this.dependencies.post(
          account,
          this.requestOptions(operation.context, operation.controller.signal)
        )
      );
    } catch (error) {
      connection = await this.reconcileConnect(
        operation,
        account.epicAccountId,
        error
      );
    }
    this.assertActive(operation);
    if (
      !connection.connected ||
      connection.epicAccountId !== account.epicAccountId
    )
      throw new EpicIntegrationError("invalid-response");
    return connection;
  }
}
