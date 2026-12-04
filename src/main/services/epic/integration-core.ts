import { randomUUID } from "node:crypto";
import type { EpicErrorCode, EpicOperationResult } from "../../../types/epic-integration.types";
import { EPIC_CONNECTION_ID_PATTERN, EpicIntegrationError } from "./auth-protocol.js";
import { EpicIntegrationCoreLayer3 } from "./integration-core-parts/integration-core-layer-3";
import { hasHttpResponse, safeError } from "./integration-core-parts/integration-core-shared";
import type { EpicOperation } from "./integration-core-parts/integration-core-shared";
export * from "./integration-core-parts/integration-core-shared";

export class EpicIntegrationCore extends EpicIntegrationCoreLayer3 {
  protected async reconcileDisconnect(
    operation: EpicOperation,
    connectionId: string,
    error: unknown
  ) {
    this.assertActive(operation);
    const cause = safeError(error);
    const stale =
      cause === "account-in-use" ||
      cause === "stale-connection" ||
      cause === "different-account";
    if (
      !stale &&
      (hasHttpResponse(error) || (cause !== "network" && cause !== "timeout"))
    )
      throw error;
    if (this.state) this.state.verification = "unconfirmed";
    const latest = await this.readRemote(operation);
    this.assertActive(operation);
    await this.applyRemote(operation.context, latest, () =>
      this.isActive(operation)
    );
    if (stale) throw new EpicIntegrationError("stale-connection");
    if (latest.connected)
      throw new EpicIntegrationError(
        latest.connectionId === connectionId ? cause : "stale-connection"
      );
  }

  protected async performDisconnect(
    operation: EpicOperation,
    connectionId: string
  ): Promise<EpicOperationResult> {
    const context = operation.context;
    let failure: EpicErrorCode | undefined;
    let result: EpicOperationResult = { ok: false, error: "network" };
    try {
      const cached = this.snapshot(context).connection;
      if (cached?.connected && cached.connectionId !== connectionId) {
        throw new EpicIntegrationError("stale-connection");
      }
      try {
        await this.dependencies.delete(
          connectionId,
          this.requestOptions(context, operation.controller.signal)
        );
      } catch (error) {
        await this.reconcileDisconnect(operation, connectionId, error);
      }
      this.assertActive(operation);
      const updatedState = await this.applyRemote(
        context,
        { connected: false },
        () => this.isActive(operation),
        connectionId
      );
      if (updatedState.error)
        throw new EpicIntegrationError(updatedState.error);
      result = { ok: true };
    } catch (error) {
      failure = safeError(error);
      result = { ok: false, error: failure };
    } finally {
      const cleanupError = await this.finish(operation, failure);
      if (cleanupError) result = { ok: false, error: cleanupError };
    }
    return result;
  }

  public async disconnect(connectionId: unknown): Promise<EpicOperationResult> {
    const context = this.dependencies.getAuthContext();
    if (this.stopping) return { ok: false, error: "operation-cancelled" };
    if (!context) return { ok: false, error: "hydra-auth-required" };
    if (
      typeof connectionId !== "string" ||
      !EPIC_CONNECTION_ID_PATTERN.test(connectionId)
    ) {
      return { ok: false, error: "stale-connection" };
    }
    if (this.operation?.status === "disconnecting") {
      return { ok: false, error: "operation-in-progress" };
    }
    await this.cancelActive();
    if (!this.isCurrent(context))
      return { ok: false, error: "operation-cancelled" };
    if (this.operation) return { ok: false, error: "operation-in-progress" };
    const operation: EpicOperation = {
      id: randomUUID(),
      context,
      controller: new AbortController(),
      status: "disconnecting",
      cancelled: false,
    };
    this.operation = operation;
    this.invalidateQueries();
    this.emit(context);
    operation.task = this.performDisconnect(operation, connectionId);
    return operation.task;
  }
}
