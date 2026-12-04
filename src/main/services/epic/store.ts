import type { EpicConnectedConnection } from "../../../types/epic-integration.types";
import { EpicConnectionStoreLayer1 } from "./store-parts/store-layer-1";
import { EpicStoreError, isBundle, getEpicStoreScopeKey } from "./store-parts/store-shared";
import type { EpicStoreScope, EpicSessionBundle } from "./store-parts/store-shared";
export * from "./store-parts/store-shared";

export class EpicConnectionStore extends EpicConnectionStoreLayer1 {
  async refreshSession(
    scope: EpicStoreScope,
    connection: EpicConnectedConnection,
    bundle: EpicSessionBundle,
    isCurrent: () => boolean,
    sourceBundle?: EpicSessionBundle
  ) {
    const key = getEpicStoreScopeKey(scope);
    return this.enqueue(key, async () => {
      this.assertUnblocked(key);
      this.assertCurrent(isCurrent);
      const previous = await this.readRecord(key);
      if (
        !previous ||
        previous.connection.connectionId !== connection.connectionId ||
        previous.connection.epicAccountId !== connection.epicAccountId
      )
        throw new EpicStoreError("stale-connection");
      if (!isBundle(bundle, connection.epicAccountId))
        throw new EpicStoreError("invalid-response");
      // A completed operation cannot overwrite credentials rotated by a newer lease.
      if (
        sourceBundle &&
        isBundle(previous.bundle, connection.epicAccountId) &&
        (previous.bundle.user.refresh_token !==
          sourceBundle.user.refresh_token ||
          previous.bundle.user.access_token !== sourceBundle.user.access_token)
      )
        return this.describe(previous);
      return this.writeRecord(
        key,
        previous,
        { ...previous, bundle },
        isCurrent
      );
    });
  }

  async remove(
    scope: EpicStoreScope,
    isCurrent: () => boolean,
    expectedConnectionId?: string
  ): Promise<void> {
    const key = getEpicStoreScopeKey(scope);
    return this.enqueue(key, async () => {
      this.assertCurrent(isCurrent);
      const previous = await this.readRecord(key);
      this.assertCurrent(isCurrent);
      if (
        expectedConnectionId &&
        previous &&
        previous.connection.connectionId !== expectedConnectionId
      )
        throw new EpicStoreError("stale-connection");
      try {
        await this.database!.del(key, { sync: true });
        this.blocked.delete(key);
      } catch {
        this.blocked.add(key);
        throw new EpicStoreError("cleanup-failed");
      }
    });
  }

  close(): Promise<void> {
    this.closing ??= (async () => {
      await Promise.allSettled(this.queues.values());
      await this.opening?.catch(() => undefined);
      try {
        await this.database?.close();
        this.database = null;
      } catch {
        this.closing = null;
        throw new EpicStoreError("persistence-failed");
      }
    })();
    return this.closing;
  }
}
