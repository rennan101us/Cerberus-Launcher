import type { EpicConnectedConnection, EpicConnection, EpicConnectionState, EpicErrorCode, EpicSessionState } from "../../../../types/epic-integration.types";
import { EpicIntegrationError } from "../auth-protocol.js";
import type { EpicStoredConnection } from "../store";
import { EPIC_HYDRA_REQUEST_TIMEOUT_MS, safeError } from "./integration-core-shared";
import type { EpicAuthContext, EpicRequestOptions, EpicIntegrationDependencies, EpicOperation } from "./integration-core-shared";

export class EpicIntegrationCoreLayer1 {
  protected operation: EpicOperation | null = null;

  protected state: EpicConnectionState | null = null;

  protected revision = 0;

  protected stopping = false;

  protected shuttingDown: Promise<void> | null = null;

  protected stateContext: EpicAuthContext | null = null;

  protected cached: {
    context: EpicAuthContext;
    connection: EpicConnectedConnection | null;
    sessionState: EpicSessionState;
    refreshExpiresAt?: number;
    error?: EpicErrorCode;
  } | null = null;

  protected readonly reads = new Set<Promise<EpicConnectionState>>();

  protected pendingCleanup: Promise<unknown> = Promise.resolve();

  protected readonly queries = new Set<AbortController>();

  protected readonly cleanupRetries = new Set<EpicOperation>();

  constructor(protected readonly dependencies: EpicIntegrationDependencies) {}

  protected isCurrent(context: EpicAuthContext) {
    return !this.stopping && this.dependencies.isAuthContextCurrent(context);
  }

  protected isActive(operation: EpicOperation) {
    return (
      this.operation === operation &&
      !operation.cancelled &&
      this.isCurrent(operation.context)
    );
  }

  protected assertActive(operation: EpicOperation) {
    if (!this.isActive(operation))
      throw new EpicIntegrationError("operation-cancelled");
  }

  protected requestOptions(
    context: EpicAuthContext,
    signal: AbortSignal
  ): EpicRequestOptions {
    if (!this.isCurrent(context))
      throw new EpicIntegrationError("operation-cancelled");
    return {
      authContext: context,
      timeout: EPIC_HYDRA_REQUEST_TIMEOUT_MS,
      signal,
    };
  }

  public async initialize() {
    if (this.stopping) throw new EpicIntegrationError("operation-cancelled");
    await this.dependencies.store.open();
  }

  protected matches(a: EpicAuthContext | null | undefined, b: EpicAuthContext) {
    return (
      a?.userId === b.userId &&
      a.environment === b.environment &&
      a.generation === b.generation
    );
  }

  protected cacheStored(
    context: EpicAuthContext,
    stored: EpicStoredConnection | null
  ) {
    this.cached = {
      context,
      connection: stored?.connection ?? null,
      sessionState: stored?.sessionState ?? "missing",
      ...(stored?.bundle
        ? {
            refreshExpiresAt: Date.parse(
              stored.bundle.user.refresh_expires_at as string
            ),
          }
        : {}),
    };
  }

  protected snapshot(
    context = this.dependencies.getAuthContext()
  ): EpicConnectionState {
    const availability = this.dependencies.availability();
    if (!context)
      return {
        hydraLoggedIn: false,
        hydraUserId: null,
        availability,
        connection: null,
        verification: "unconfirmed",
        sessionState: "missing",
        operation: null,
      };
    const cached = this.matches(this.cached?.context, context)
      ? this.cached
      : null;
    const previous = this.matches(this.stateContext, context)
      ? this.state
      : null;
    const active =
      this.operation && this.isActive(this.operation) ? this.operation : null;
    const error = cached?.error ?? previous?.error;
    const sessionState =
      cached?.sessionState === "ready" && cached.refreshExpiresAt! <= Date.now()
        ? "expired"
        : (cached?.sessionState ?? "missing");
    return {
      hydraLoggedIn: true,
      hydraUserId: context.userId,
      availability,
      connection: previous?.connection ??
        cached?.connection ?? { connected: false },
      verification: previous?.verification ?? "unconfirmed",
      sessionState,
      operation: active ? { id: active.id, status: active.status } : null,
      ...(error ? { error } : {}),
    };
  }

  protected emit(context: EpicAuthContext | null, error?: EpicErrorCode) {
    if (this.stopping || (context && !this.isCurrent(context))) return;
    this.state = { ...this.snapshot(context), ...(error ? { error } : {}) };
    this.stateContext = context;
    this.dependencies.emit(this.state);
  }

  protected invalidateQueries() {
    this.revision++;
    for (const query of this.queries) query.abort();
  }

  protected async hydrate(context: EpicAuthContext, isCurrent: () => boolean) {
    try {
      const stored = await this.dependencies.store.read(context);
      if (isCurrent()) this.cacheStored(context, stored);
    } catch (error) {
      if (isCurrent())
        this.cached = {
          context,
          connection: this.matches(this.cached?.context, context)
            ? this.cached!.connection
            : null,
          sessionState: "unavailable",
          error: safeError(error),
        };
    }
  }

  protected remoteState(
    context: EpicAuthContext,
    connection: EpicConnection,
    error?: EpicErrorCode
  ) {
    this.stateContext = context;
    this.state = {
      ...this.snapshot(context),
      connection,
      verification: "confirmed",
      ...(error
        ? { error, sessionState: "unavailable" as const }
        : { error: undefined }),
    };
    this.revision++;
    this.dependencies.emit(this.state);
    return this.state;
  }

  protected async applyRemote(
    context: EpicAuthContext,
    connection: EpicConnection,
    isCurrent: () => boolean,
    expectedConnectionId?: string
  ) {
    if (!isCurrent()) throw new EpicIntegrationError("operation-cancelled");
    const previousConnection = this.cached?.connection ?? null;
    let error: EpicErrorCode | undefined;
    let stored: EpicStoredConnection | null = null;
    try {
      if (connection.connected)
        stored = await this.dependencies.store.cacheConnection(
          context,
          connection,
          isCurrent
        );
      else
        await this.dependencies.store.remove(
          context,
          isCurrent,
          expectedConnectionId
        );
    } catch (cause) {
      error = safeError(cause);
      if (error === "operation-cancelled" || error === "stale-connection")
        throw cause;
    }
    if (!isCurrent()) throw new EpicIntegrationError("operation-cancelled");
    this.cacheStored(context, stored);
    if (error)
      this.cached = {
        context,
        connection: connection.connected ? connection : null,
        sessionState: "unavailable",
        error,
      };
    await this.dependencies.connectionChanged?.(
      context,
      previousConnection,
      connection
    );
    if (!isCurrent()) throw new EpicIntegrationError("operation-cancelled");
    return this.remoteState(context, connection, error);
  }
}
