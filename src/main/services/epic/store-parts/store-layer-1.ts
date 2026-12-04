import { EPIC_LEGACY_RUN_ID_PATTERN } from "../sync-protocol.js";
import { ClassicLevel } from "classic-level";
import fs from "node:fs/promises";
import path from "node:path";
import type { EpicConnectedConnection } from "../../../../types/epic-integration.types";
import { isRecord } from "../auth-protocol.js";
import { EPIC_STORE_MAX_RECORD_BYTES, STORE_DIRECTORY_MODE, EpicStoreError, isConnection, isBundle, publicConnection, getEpicStoreScopeKey } from "./store-shared";
import type { EpicStoreScope, EpicSessionBundle, EpicStoredConnection, StoredRecord, EpicStoreDatabase, EpicStoreOptions } from "./store-shared";

export class EpicConnectionStoreLayer1 {
  protected readonly directory: string;

  protected database: EpicStoreDatabase | null = null;

  protected opening: Promise<void> | null = null;

  protected closing: Promise<void> | null = null;

  protected readonly queues = new Map<string, Promise<unknown>>();

  protected readonly blocked = new Set<string>();

  constructor(protected readonly options: EpicStoreOptions) {
    this.directory = path.join(options.userDataPath, "epic-sessions-db");
  }

  protected async openDatabase() {
    try {
      await fs.mkdir(this.directory, {
        recursive: true,
        mode: STORE_DIRECTORY_MODE,
      });
      const stat = await fs.lstat(this.directory);
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new Error("Invalid Epic store directory");
      if (process.platform !== "win32")
        await fs.chmod(this.directory, STORE_DIRECTORY_MODE);
      if (this.closing !== null) throw new Error("Epic store is closing");
      // ClassicLevel auto-opens; the protected directory must already exist.
      this.database = this.options.createDatabase
        ? this.options.createDatabase(this.directory)
        : new ClassicLevel<string, unknown>(this.directory, {
            valueEncoding: "json",
          });
      await this.database.open();
    } catch {
      await this.database?.close().catch(() => undefined);
      this.database = null;
      throw new EpicStoreError("persistence-failed");
    }
  }

  async open(): Promise<void> {
    if (this.closing !== null) throw new EpicStoreError("persistence-failed");
    if (this.opening !== null) return this.opening;
    if (this.database) return;
    const opening = this.openDatabase();
    this.opening = opening;
    try {
      await opening;
    } finally {
      this.opening = null;
    }
  }

  protected enqueue<T>(key: string, task: () => Promise<T>): Promise<T> {
    if (this.closing !== null)
      return Promise.reject(new EpicStoreError("persistence-failed"));
    const result = (this.queues.get(key) ?? Promise.resolve())
      .catch(() => undefined)
      .then(task);
    this.queues.set(key, result);
    void result
      .finally(() => {
        if (this.queues.get(key) === result) this.queues.delete(key);
      })
      .catch(() => undefined);
    return result;
  }

  protected assertCurrent(isCurrent: () => boolean) {
    if (!isCurrent()) throw new EpicStoreError("operation-cancelled");
  }

  protected assertUnblocked(key: string) {
    if (this.blocked.has(key)) throw new EpicStoreError("cleanup-failed");
  }

  protected async readRecord(key: string): Promise<StoredRecord | null> {
    try {
      if (this.opening !== null) await this.opening;
      else if (!this.database) await this.open();
      let value: unknown;
      try {
        value = await this.database!.get(key);
      } catch (error) {
        if (
          isRecord(error) &&
          (error.code === "LEVEL_NOT_FOUND" ||
            error.code === "LEVEL_DECODE_ERROR")
        )
          return null;
        throw error;
      }
      if (value === undefined) return null;
      if (
        Buffer.byteLength(JSON.stringify(value), "utf8") >
          EPIC_STORE_MAX_RECORD_BYTES ||
        !isRecord(value) ||
        value.schemaVersion !== 1 ||
        !isConnection(value.connection)
      ) {
        // Confirmed API metadata or a new login can replace unusable local data.
        return null;
      }
      return {
        schemaVersion: 1,
        connection: publicConnection({
          ...value.connection,
          ...(typeof value.connection.latestSyncRun?.id === "string" &&
          EPIC_LEGACY_RUN_ID_PATTERN.test(value.connection.latestSyncRun.id)
            ? { latestSyncRun: null }
            : {}),
        }),
        ...(value.bundle === undefined ? {} : { bundle: value.bundle }),
      };
    } catch (error) {
      if (error instanceof EpicStoreError) throw error;
      throw new EpicStoreError("persistence-failed");
    }
  }

  protected describe(record: StoredRecord): EpicStoredConnection {
    const connection = publicConnection(record.connection);
    if (record.bundle === undefined)
      return { connection, sessionState: "missing" };
    if (!isBundle(record.bundle, connection.epicAccountId))
      return { connection, sessionState: "unavailable" };
    if (
      Date.parse(record.bundle.user.refresh_expires_at as string) <= Date.now()
    )
      return { connection, sessionState: "expired" };
    return { connection, sessionState: "ready", bundle: record.bundle };
  }

  async read(scope: EpicStoreScope): Promise<EpicStoredConnection | null> {
    const key = getEpicStoreScopeKey(scope);
    return this.enqueue(key, async () => {
      this.assertUnblocked(key);
      const record = await this.readRecord(key);
      return record ? this.describe(record) : null;
    });
  }

  protected async writeRecord(
    key: string,
    previous: StoredRecord | null,
    record: StoredRecord,
    isCurrent: () => boolean,
    onCommitted?: (stored: EpicStoredConnection) => void
  ): Promise<EpicStoredConnection> {
    try {
      const serialized = JSON.stringify(record);
      if (Buffer.byteLength(serialized, "utf8") > EPIC_STORE_MAX_RECORD_BYTES)
        throw new EpicStoreError("invalid-response");
      const detached: StoredRecord = JSON.parse(serialized);
      this.assertCurrent(isCurrent);
      await this.database!.put(key, detached, { sync: true });
      if (!isCurrent()) {
        try {
          if (previous) await this.database!.put(key, previous, { sync: true });
          else await this.database!.del(key, { sync: true });
        } catch {
          this.blocked.add(key);
          throw new EpicStoreError("cleanup-failed");
        }
        throw new EpicStoreError("operation-cancelled");
      }
      const stored = this.describe(detached);
      // End cancelability synchronously, before the caller's await resumes.
      onCommitted?.(stored);
      return stored;
    } catch (error) {
      if (error instanceof EpicStoreError) throw error;
      throw new EpicStoreError("persistence-failed");
    }
  }

  async cacheConnection(
    scope: EpicStoreScope,
    connection: EpicConnectedConnection,
    isCurrent: () => boolean
  ): Promise<EpicStoredConnection> {
    const key = getEpicStoreScopeKey(scope);
    return this.enqueue(key, async () => {
      this.assertUnblocked(key);
      this.assertCurrent(isCurrent);
      if (!isConnection(connection))
        throw new EpicStoreError("invalid-response");
      const previous = await this.readRecord(key);
      const sameConnection =
        previous?.connection.connectionId === connection.connectionId &&
        previous.connection.epicAccountId === connection.epicAccountId;
      return this.writeRecord(
        key,
        previous,
        {
          schemaVersion: 1,
          connection: publicConnection(connection),
          ...(sameConnection && previous.bundle !== undefined
            ? { bundle: previous.bundle }
            : {}),
        },
        isCurrent
      );
    });
  }

  async save(
    scope: EpicStoreScope,
    connection: EpicConnectedConnection,
    bundle: EpicSessionBundle,
    isCurrent: () => boolean,
    onCommitted?: (stored: EpicStoredConnection) => void
  ): Promise<EpicStoredConnection> {
    const key = getEpicStoreScopeKey(scope);
    return this.enqueue(key, async () => {
      this.assertUnblocked(key);
      this.assertCurrent(isCurrent);
      if (
        !isConnection(connection) ||
        !isBundle(bundle, connection.epicAccountId)
      )
        throw new EpicStoreError("invalid-response");
      const previous = await this.readRecord(key);
      return this.writeRecord(
        key,
        previous,
        {
          schemaVersion: 1,
          connection: publicConnection(connection),
          bundle: { user: bundle.user, version: bundle.version },
        },
        isCurrent,
        onCommitted
      );
    });
  }
}
