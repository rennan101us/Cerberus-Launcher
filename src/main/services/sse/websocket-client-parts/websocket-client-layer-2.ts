import { summarizeNetworkError } from "../../network-error-summary.js";
import { RealtimeWebSocketClientLayer1 } from "./websocket-client-layer-1";
import { INITIAL_RECONNECT_DELAY_MS, DROPPED_CONNECTION_SPREAD_MS, RESUME_RECONNECT_SPREAD_MS, MIN_RANDOMIZED_DELAY_MS, MAX_SEEN_EVENT_IDS, SERVICE_RESTART_CLOSE, TRY_AGAIN_LATER_CLOSE, HANDSHAKE_TIMEOUT_MS, fullJitterDelay, parseRetryAfter, parseRealtimeEnvelope, retryHintFromCloseReason } from "./websocket-client-shared";
import type { AttemptResult } from "./websocket-client-shared";

export class RealtimeWebSocketClientLayer2 extends RealtimeWebSocketClientLayer1 {
  protected async connectOnce(
    epoch: number,
    signal: AbortSignal,
    onOpen: () => void
  ): Promise<AttemptResult> {
    const credentials = await this.getToken(epoch, signal);
    if (!credentials || signal.aborted || epoch !== this.epoch) {
      return { connected: false, retryAfterMs: null, serverDrain: false };
    }

    return new Promise((resolve) => {
      let connected = false;
      let settled = false;
      let retryAfterMs: number | null = null;
      let heartbeat: NodeJS.Timeout | null = null;
      let alive = true;
      const socket = this.createSocket(credentials.url, {
        headers: { Authorization: `Bearer ${credentials.value}` },
        handshakeTimeout: HANDSHAKE_TIMEOUT_MS,
      });
      this.socket = socket;
      const isActive = () =>
        !signal.aborted && epoch === this.epoch && this.socket === socket;

      const finish = (serverDrain = false) => {
        if (settled) return;
        settled = true;
        if (heartbeat) clearInterval(heartbeat);
        signal.removeEventListener("abort", abort);
        if (this.socket === socket) this.socket = null;
        resolve({ connected, retryAfterMs, serverDrain });
      };
      const abort = () => {
        socket.terminate();
        finish();
      };

      signal.addEventListener("abort", abort, { once: true });
      socket.on("open", () => {
        if (!isActive()) return socket.terminate();
        connected = true;
        alive = true;
        this.log.info("Realtime WebSocket connected");
        onOpen();

        // WebSocket control frames avoid application messages that wake a
        // hibernating Durable Object solely to service launcher heartbeats.
        heartbeat = setInterval(() => {
          if (!isActive()) return;
          if (!alive) {
            socket.terminate();
            return;
          }
          alive = false;
          socket.ping();
        }, this.heartbeatIntervalMs);
      });
      socket.on("ping", () => {
        if (!isActive()) return;
        alive = true;
      });
      socket.on("pong", () => {
        if (!isActive()) return;
        alive = true;
      });
      socket.on("message", (data) => {
        if (!isActive()) return;
        alive = true;
        const envelope = parseRealtimeEnvelope(data);
        if (!envelope) {
          this.log.warn("Ignored malformed realtime WebSocket message");
          return;
        }
        if (envelope.event === "friendPresence") {
          const highestVersion =
            this.highestPresenceVersion.get(envelope.payload.friendId) ?? 0;
          if (envelope.payload.version <= highestVersion) return;
          this.highestPresenceVersion.set(
            envelope.payload.friendId,
            envelope.payload.version
          );
        }
        if (
          this.seenEventIds.has(envelope.eventId) ||
          this.pendingEventIds.has(envelope.eventId)
        )
          return;

        this.pendingEventIds.add(envelope.eventId);
        void Promise.resolve()
          .then(() => this.options.onEvent(envelope, signal))
          .then(() => {
            if (epoch !== this.epoch || !this.masterAbort) return;
            this.seenEventIds.add(envelope.eventId);
            if (this.seenEventIds.size > MAX_SEEN_EVENT_IDS) {
              const oldest = this.seenEventIds.values().next().value;
              if (oldest) this.seenEventIds.delete(oldest);
            }
          })
          .catch((error: unknown) => {
            if (!isActive()) return;
            this.log.error(
              `Failed to handle realtime ${envelope.event} event`,
              summarizeNetworkError(error)
            );
            try {
              this.options.onEventFailure?.(signal);
            } catch (resyncError) {
              this.log.error(
                "Failed to start realtime resync",
                summarizeNetworkError(resyncError)
              );
            }
          })
          .finally(() => {
            if (epoch === this.epoch) {
              this.pendingEventIds.delete(envelope.eventId);
            }
          });
      });
      socket.on("unexpected-response", (_request, response) => {
        if (!isActive()) {
          response.resume();
          return;
        }
        retryAfterMs = parseRetryAfter(
          response.headers["retry-after"],
          this.now()
        );
        if (response.statusCode === 401 || response.statusCode === 403) {
          this.cachedToken = null;
        }
        response.resume();
        socket.terminate();
        finish(response.statusCode === 503);
      });
      socket.on("error", (error) => {
        if (isActive())
          this.log.error("Realtime socket error", summarizeNetworkError(error));
      });
      socket.on("close", (code, reason) => {
        if (epoch !== this.epoch) return finish();
        retryAfterMs ??= retryHintFromCloseReason(reason);
        finish(
          code === SERVICE_RESTART_CLOSE || code === TRY_AGAIN_LATER_CLOSE
        );
      });
    });
  }

  protected nextReconnectDelay(
    attempt: number,
    resumeRequested: boolean,
    result: AttemptResult
  ) {
    if (resumeRequested) {
      return (
        MIN_RANDOMIZED_DELAY_MS +
        Math.floor(this.random() * RESUME_RECONNECT_SPREAD_MS)
      );
    }
    if (result.retryAfterMs !== null) {
      return (
        result.retryAfterMs +
        MIN_RANDOMIZED_DELAY_MS +
        Math.floor(this.random() * INITIAL_RECONNECT_DELAY_MS)
      );
    }
    if (result.connected || result.serverDrain) {
      return (
        INITIAL_RECONNECT_DELAY_MS +
        Math.floor(this.random() * DROPPED_CONNECTION_SPREAD_MS)
      );
    }
    return fullJitterDelay(attempt, this.random);
  }
}
