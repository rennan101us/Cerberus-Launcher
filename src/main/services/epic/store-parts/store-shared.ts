import { epicConnectionCapabilities, parseEpicSyncRun } from "../sync-protocol.js";
import { createHash } from "node:crypto";
import { trimTrailingSlashes } from "../../../../shared/trim-trailing-slashes.js";
import type { EpicConnectedConnection, EpicErrorCode, EpicSessionState } from "../../../../types/epic-integration.types";
import { EPIC_CONNECTION_ID_PATTERN, isRecord, validateLegendarySession, validateLegendaryVersion } from "../auth-protocol.js";

export const EPIC_STORE_MAX_RECORD_BYTES = 1024 * 1024;

export const STORE_DIRECTORY_MODE = 0o700;

export interface EpicStoreScope {
  environment: string;
  userId: string;
}

export interface EpicSessionBundle {
  user: Record<string, unknown>;
  version: Record<string, unknown>;
}

export interface EpicStoredConnection {
  connection: EpicConnectedConnection;
  sessionState: EpicSessionState;
  bundle?: EpicSessionBundle;
}

export interface StoredRecord {
  schemaVersion: 1;
  connection: EpicConnectedConnection;
  bundle?: unknown;
}

export interface EpicStoreDatabase {
  open(): Promise<void>;
  close(): Promise<void>;
  get(key: string): Promise<unknown>;
  put(key: string, value: unknown, options: { sync: true }): Promise<void>;
  del(key: string, options: { sync: true }): Promise<void>;
}

export interface EpicStoreOptions {
  userDataPath: string;
  createDatabase?: (directory: string) => EpicStoreDatabase;
}

export class EpicStoreError extends Error {
  constructor(public readonly code: EpicErrorCode) {
    super(code);
    this.name = "EpicStoreError";
  }
}

export const isConnection = (value: unknown): value is EpicConnectedConnection =>
  isRecord(value) &&
  value.connected === true &&
  typeof value.connectionId === "string" &&
  EPIC_CONNECTION_ID_PATTERN.test(value.connectionId) &&
  typeof value.epicAccountId === "string" &&
  /^[a-f0-9]{32}$/.test(value.epicAccountId) &&
  typeof value.displayName === "string" &&
  value.displayName.trim().length > 0 &&
  typeof value.connectedAt === "string" &&
  Number.isFinite(Date.parse(value.connectedAt));

export const isBundle = (
  value: unknown,
  epicAccountId: string
): value is EpicSessionBundle => {
  if (!isRecord(value)) return false;
  try {
    const user = validateLegendarySession(value.user);
    validateLegendaryVersion(value.version);
    return (user.account_id as string).toLowerCase() === epicAccountId;
  } catch {
    return false;
  }
};

export const publicConnection = (
  connection: EpicConnectedConnection
): EpicConnectedConnection => ({
  connected: true,
  connectionId: connection.connectionId,
  epicAccountId: connection.epicAccountId,
  displayName: connection.displayName,
  connectedAt: connection.connectedAt,
  ...epicConnectionCapabilities(connection.capabilities),
  lastSyncedAt: connection.lastSyncedAt ?? null,
  latestSyncRun: connection.latestSyncRun
    ? parseEpicSyncRun(connection.latestSyncRun)
    : null,
});

export const getEpicStoreScopeKey = (scope: EpicStoreScope): string => {
  try {
    const environment = new URL(scope.environment);
    if (
      !["http:", "https:"].includes(environment.protocol) ||
      environment.username ||
      environment.password ||
      environment.search ||
      environment.hash ||
      typeof scope.userId !== "string" ||
      !scope.userId?.length ||
      scope.userId.trim() !== scope.userId
    )
      throw new Error("Invalid Epic store scope");
    return createHash("sha256")
      .update(
        JSON.stringify([
          trimTrailingSlashes(environment.toString()),
          scope.userId,
        ])
      )
      .digest("hex");
  } catch {
    throw new EpicStoreError("invalid-response");
  }
};
