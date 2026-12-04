import { randomUUID } from "node:crypto";
import type { EpicErrorCode, EpicOperationResult, EpicStartAuthResult } from "../../../../types/epic-integration.types";
import { EpicIntegrationError, isRecord, validateEpicAuthorizationCode } from "../auth-protocol.js";
import { EpicIntegrationCoreLayer2 } from "./integration-core-layer-2";
import { safeError, getEpicConnectPayload } from "./integration-core-shared";
import type { EpicOperation } from "./integration-core-shared";

export class EpicIntegrationCoreLayer3 extends EpicIntegrationCoreLayer2 {
  protected async connect(
    operation: EpicOperation,
    code: string
  ): Promise<EpicOperationResult> {
    let failure: EpicErrorCode | undefined;
    let result: EpicOperationResult = { ok: false, error: "auth-failed" };
    try {
      this.assertActive(operation);
      if (!operation.runner) throw new EpicIntegrationError("auth-failed");
      const bundle = await operation.runner.authenticate(code);
      this.assertActive(operation);
      const account = getEpicConnectPayload(bundle.user);
      const linked = this.state?.connection;
      if (linked?.connected && linked.epicAccountId !== account.epicAccountId) {
        throw new EpicIntegrationError("different-account");
      }
      operation.status = "connecting";
      this.invalidateQueries();
      this.emit(operation.context);
      const connection = await this.confirmConnection(operation, account);
      this.assertActive(operation);
      // The server link is real even if local persistence subsequently fails.
      this.remoteState(operation.context, connection);
      if (!(await this.cleanupOperation(operation)))
        throw new EpicIntegrationError("cleanup-failed");
      this.assertActive(operation);
      await this.dependencies.store.save(
        operation.context,
        connection,
        bundle,
        () => this.isActive(operation),
        (stored) => {
          this.cacheStored(operation.context, stored);
          this.operation = null;
          this.stateContext = operation.context;
          this.state = {
            ...this.snapshot(operation.context),
            connection,
            verification: "confirmed",
            error: undefined,
          };
        }
      );
      this.emit(operation.context);
      result = { ok: true };
    } catch (error) {
      failure = safeError(error);
      if (
        this.isCurrent(operation.context) &&
        (failure === "persistence-failed" || failure === "cleanup-failed")
      ) {
        this.cached = {
          context: operation.context,
          connection: this.state?.connection?.connected
            ? this.state.connection
            : null,
          sessionState: "unavailable",
          error: failure,
        };
      }
      result = { ok: false, error: failure };
    } finally {
      const cleanupError = await this.finish(operation, failure);
      if (cleanupError) result = { ok: false, error: cleanupError };
    }
    return result;
  }

  protected async completeAuth(
    operation: EpicOperation,
    input: unknown
  ): Promise<EpicOperationResult> {
    if (!this.isActive(operation)) {
      return { ok: false, error: "invalid-operation" };
    }
    if (operation.status !== "awaiting-login" || operation.task !== undefined) {
      return { ok: false, error: "operation-in-progress" };
    }
    let code: string;
    try {
      code = validateEpicAuthorizationCode(input);
    } catch {
      return this.failWindow(operation, "invalid-response");
    }
    operation.status = "authenticating";
    operation.window?.close();
    this.emit(operation.context);
    operation.task = this.connect(operation, code);
    return operation.task;
  }

  protected cancelActive() {
    const operation = this.operation;
    if (!operation) return this.pendingCleanup;
    operation.cancelled = true;
    operation.controller.abort();
    for (const query of this.queries) query.abort();
    operation.window?.close();
    this.pendingCleanup =
      operation.task ??
      operation.preparation ??
      this.finish(operation, "operation-cancelled");
    return this.pendingCleanup;
  }

  public async cancelAuth(operationId: string): Promise<EpicOperationResult> {
    const operation = this.operation;
    if (operation?.id !== operationId || !this.isCurrent(operation.context)) {
      return { ok: false, error: "invalid-operation" };
    }
    const result = await this.cancelActive();
    if (
      result === "cleanup-failed" ||
      (isRecord(result) && result.error === "cleanup-failed")
    ) {
      return { ok: false, error: "cleanup-failed" };
    }
    return { ok: true };
  }

  protected async prepareAuth(
    operation: EpicOperation
  ): Promise<EpicStartAuthResult> {
    const context = operation.context;
    try {
      const [connectionResult, binaryResult] = await Promise.allSettled([
        this.getConnection(),
        this.dependencies.checkBinary(),
      ]);
      this.assertActive(operation);
      if (connectionResult.status === "rejected") throw connectionResult.reason;
      const state = connectionResult.value;
      if (state.verification !== "confirmed" || state.error) {
        throw new EpicIntegrationError(state.error ?? "api-unavailable");
      }
      if (binaryResult.status === "rejected") throw binaryResult.reason;
      operation.runner = await this.dependencies.createRunner(
        binaryResult.value,
        operation.controller.signal
      );
      this.assertActive(operation);
      operation.window = this.dependencies.openWindow({
        onCode: (code) => this.completeAuth(operation, code),
        onCancel: () => this.cancelAuth(operation.id),
        onError: (error) => this.failWindow(operation, error),
      });
      this.emit(context);
      return { ok: true, operationId: operation.id };
    } catch (error) {
      const code = safeError(error);
      const cleanupError = await this.finish(operation, code);
      return { ok: false, error: cleanupError ?? code };
    }
  }

  public async startAuth(): Promise<EpicStartAuthResult> {
    await this.pendingCleanup;
    if (this.stopping) return { ok: false, error: "operation-cancelled" };
    if (!(await this.retryCleanup()))
      return { ok: false, error: "cleanup-failed" };
    if (this.stopping) return { ok: false, error: "operation-cancelled" };
    if (this.operation) return { ok: false, error: "operation-in-progress" };
    const context = this.dependencies.getAuthContext();
    if (!context) return { ok: false, error: "hydra-auth-required" };
    const available = this.dependencies.availability();
    if (!available.available)
      return { ok: false, error: available.reason ?? "legendary-unavailable" };
    const operation: EpicOperation = {
      id: randomUUID(),
      context,
      controller: new AbortController(),
      status: "awaiting-login",
      cancelled: false,
    };
    this.operation = operation;
    operation.preparation = this.prepareAuth(operation);
    try {
      return await operation.preparation;
    } finally {
      operation.preparation = undefined;
    }
  }

  public async authContextChanged() {
    this.invalidateQueries();
    const cleanup = this.cancelActive();
    const context = this.dependencies.getAuthContext();
    this.state = null;
    this.stateContext = null;
    this.cached = null;
    this.emit(context);
    await cleanup;
    if (context && this.isCurrent(context)) await this.getConnection();
  }

  shutdown(): Promise<void> {
    if (this.shuttingDown !== null) return this.shuttingDown;
    this.stopping = true;
    this.invalidateQueries();
    this.shuttingDown = (async () => {
      try {
        await this.cancelActive();
        await Promise.allSettled(this.reads);
        if (!(await this.retryCleanup()))
          throw new EpicIntegrationError("cleanup-failed");
        await this.dependencies.store.close();
      } catch (error) {
        this.stopping = false;
        this.shuttingDown = null;
        throw error;
      }
    })();
    return this.shuttingDown;
  }
}
