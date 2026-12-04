import { epicConnectionCapabilities, parseEpicSyncRun } from "../sync-protocol.js";
import type { EpicAccountData, EpicConnectedConnection, EpicConnection, EpicConnectionState, EpicErrorCode, EpicOperationResult, EpicStartAuthResult } from "../../../../types/epic-integration.types";
import { EPIC_ACCESS_TOKEN_MAX_LENGTH, EPIC_CONNECTION_ID_PATTERN, EPIC_DISPLAY_NAME_MAX_LENGTH, EpicIntegrationError, isRecord } from "../auth-protocol.js";
import type { EpicAuthWindow, EpicAuthWindowCallbacks } from "../auth-window";
import type { EpicSessionRunner } from "../legendary-auth";
import type { EpicConnectionStore, EpicStoreScope } from "../store";

export interface EpicAuthContext extends EpicStoreScope {
  generation: number;
}

export interface EpicRequestOptions {
  authContext: EpicAuthContext;
  timeout: number;
  signal: AbortSignal;
}

export interface EpicConnectPayload extends EpicAccountData {
  accessToken: string;
}

export interface EpicIntegrationDependencies {
  getAuthContext(): EpicAuthContext | null;
  isAuthContextCurrent(context: EpicAuthContext): boolean;
  store: Pick<
    EpicConnectionStore,
    "open" | "read" | "save" | "remove" | "cacheConnection" | "close"
  >;
  availability(): EpicConnectionState["availability"];
  checkBinary(): Promise<string>;
  createRunner(binary: string, signal: AbortSignal): Promise<EpicSessionRunner>;
  openWindow(callbacks: EpicAuthWindowCallbacks): EpicAuthWindow;
  get(options: EpicRequestOptions): Promise<unknown>;
  post(
    account: EpicConnectPayload,
    options: EpicRequestOptions
  ): Promise<unknown>;
  delete(connectionId: string, options: EpicRequestOptions): Promise<void>;
  emit(state: EpicConnectionState): void;
  connectionChanged?(
    context: EpicAuthContext,
    previous: EpicConnectedConnection | null,
    next: EpicConnection
  ): Promise<void>;
}

export interface EpicOperation {
  id: string;
  context: EpicAuthContext;
  controller: AbortController;
  status: NonNullable<EpicConnectionState["operation"]>["status"];
  cancelled: boolean;
  cleanedUp?: boolean;
  window?: EpicAuthWindow;
  runner?: EpicSessionRunner;
  task?: Promise<EpicOperationResult>;
  preparation?: Promise<EpicStartAuthResult>;
  finishing?: Promise<"cleanup-failed" | undefined>;
}

export const EPIC_HYDRA_REQUEST_TIMEOUT_MS = 20_000;

export function validateEpicConnection(response: unknown): EpicConnection {
  if (!isRecord(response) || typeof response.connected !== "boolean") {
    throw new EpicIntegrationError("invalid-response");
  }
  if (!response.connected) return { connected: false };
  if (
    typeof response.connectionId !== "string" ||
    !EPIC_CONNECTION_ID_PATTERN.test(response.connectionId) ||
    typeof response.epicAccountId !== "string" ||
    !/^[a-f0-9]{32}$/.test(response.epicAccountId) ||
    typeof response.displayName !== "string" ||
    !response.displayName.trim() ||
    typeof response.connectedAt !== "string" ||
    !Number.isFinite(Date.parse(response.connectedAt))
  ) {
    throw new EpicIntegrationError("invalid-response");
  }
  // Only public identity fields may reach the renderer.
  return {
    connected: true,
    connectionId: response.connectionId,
    epicAccountId: response.epicAccountId,
    displayName: response.displayName,
    connectedAt: response.connectedAt,
    ...epicConnectionCapabilities(
      isRecord(response.capabilities) ? response.capabilities : undefined
    ),
    lastSyncedAt:
      response.lastSyncedAt === undefined || response.lastSyncedAt === null
        ? null
        : typeof response.lastSyncedAt === "string" &&
            Number.isFinite(Date.parse(response.lastSyncedAt))
          ? response.lastSyncedAt
          : (() => {
              throw new EpicIntegrationError("invalid-response");
            })(),
    latestSyncRun:
      response.latestSyncRun === undefined || response.latestSyncRun === null
        ? null
        : parseEpicSyncRun(response.latestSyncRun),
  };
}

export function safeHttpError(response: unknown): EpicErrorCode | undefined {
  if (!isRecord(response)) return undefined;
  const status = response.status;
  if (status === 401) return "hydra-auth-required";
  if (status === 404 || status === 502 || status === 503)
    return "api-unavailable";
  if (status === 409) {
    const message = isRecord(response.data) ? response.data.message : undefined;
    if (message === "profile/epic-disconnect-required")
      return "different-account";
    if (message === "profile/epic-connection-changed")
      return "stale-connection";
    return "account-in-use";
  }
  if (status === 400) return "invalid-account-data";
  if (status === 422) return "auth-failed";
  return undefined;
}

export function hasHttpResponse(error: unknown): boolean {
  return (
    isRecord(error) &&
    isRecord(error.response) &&
    typeof error.response.status === "number"
  );
}

export function safeError(error: unknown): EpicErrorCode {
  if (error instanceof EpicIntegrationError) return error.code;
  if (!isRecord(error)) return "network";
  if (
    error.code === "persistence-failed" ||
    error.code === "cleanup-failed" ||
    error.code === "invalid-response" ||
    error.code === "stale-connection" ||
    error.code === "operation-cancelled"
  )
    return error.code;
  const httpError = safeHttpError(error.response);
  if (httpError) return httpError;
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT")
    return "timeout";
  if (error.code === "ERR_CANCELED" || error.name === "AbortError")
    return "operation-cancelled";
  return "network";
}

export function getEpicAccountId(user: Record<string, unknown>): string {
  if (
    typeof user.account_id !== "string" ||
    user.account_id.length !== 32 ||
    !/^[a-f0-9]{32}$/i.test(user.account_id)
  )
    throw new EpicIntegrationError("invalid-response");
  return user.account_id.toLowerCase();
}

export function getEpicConnectPayload(
  user: Record<string, unknown>
): EpicConnectPayload {
  const epicAccountId = getEpicAccountId(user);
  const displayName =
    typeof user.displayName === "string" ? user.displayName.trim() : "";
  if (!displayName || displayName.length > EPIC_DISPLAY_NAME_MAX_LENGTH)
    throw new EpicIntegrationError("invalid-account-data");
  const expiresAt =
    typeof user.expires_at === "string"
      ? Date.parse(user.expires_at)
      : Number.NaN;
  if (
    typeof user.access_token !== "string" ||
    user.access_token.length === 0 ||
    user.access_token.length > EPIC_ACCESS_TOKEN_MAX_LENGTH ||
    /[^\x21-\x7e]/.test(user.access_token) ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= Date.now()
  )
    throw new EpicIntegrationError("auth-failed");
  return { epicAccountId, displayName, accessToken: user.access_token };
}
