import { summarizeNetworkError } from "../network-error-summary.js";
import { RealtimeWebSocketClientLayer2 } from "./websocket-client-parts/websocket-client-layer-2";
import { TERMINAL_ATTEMPT, RESUME_RECONNECT_SPREAD_MS, MIN_RANDOMIZED_DELAY_MS } from "./websocket-client-parts/websocket-client-shared";
export * from "./websocket-client-parts/websocket-client-shared";

export class RealtimeWebSocketClient extends RealtimeWebSocketClientLayer2 {
  protected async runLoop(epoch: number, signal: AbortSignal) {
    let attempt = 0;
    let hasConnectedBefore = false;

    while (epoch === this.epoch && !signal.aborted) {
      if (this.forceReconnectRequested) {
        this.forceReconnectRequested = false;
        await this.wait(
          MIN_RANDOMIZED_DELAY_MS +
            Math.floor(this.random() * RESUME_RECONNECT_SPREAD_MS),
          signal
        );
        if (signal.aborted) return;
      }

      const attemptAbort = new AbortController();
      const abortAttempt = () => attemptAbort.abort();
      signal.addEventListener("abort", abortAttempt, { once: true });
      this.currentAttemptAbort = attemptAbort;

      const result = await this.connectOnce(epoch, attemptAbort.signal, () => {
        attempt = 0;
        if (hasConnectedBefore) this.options.onReconnect(attemptAbort.signal);
        hasConnectedBefore = true;
      })
        .catch((error: unknown) => {
          if (attemptAbort.signal.aborted) {
            return {
              connected: false,
              retryAfterMs: null,
              serverDrain: false,
            };
          }
          if (this.options.shouldStop?.(error)) return TERMINAL_ATTEMPT;
          if (!signal.aborted)
            this.log.error(
              "Realtime WebSocket error",
              summarizeNetworkError(error)
            );
          return {
            connected: false,
            retryAfterMs: null,
            serverDrain: false,
          };
        })
        .finally(() => {
          signal.removeEventListener("abort", abortAttempt);
          attemptAbort.abort();
          if (this.currentAttemptAbort === attemptAbort) {
            this.currentAttemptAbort = null;
          }
        });

      if (result === TERMINAL_ATTEMPT) {
        if (epoch === this.epoch) this.masterAbort = null;
        return;
      }

      if (epoch !== this.epoch || signal.aborted) return;

      const resumeRequested = this.forceReconnectRequested;
      this.forceReconnectRequested = false;
      attempt++;

      const delay = this.nextReconnectDelay(attempt, resumeRequested, result);

      this.log.info(
        `Realtime WebSocket reconnecting in ${Math.round(delay / 1_000)}s`
      );
      await this.wait(delay, signal);
    }
  }

  connect() {
    this.stop(false);
    this.masterAbort = new AbortController();
    void this.runLoop(this.epoch, this.masterAbort.signal);
  }

  close() {
    this.stop(true);
  }

  reconnectNow() {
    if (!this.masterAbort) return;
    this.forceReconnectRequested = true;
    this.currentAttemptAbort?.abort();
    this.sleepAbort?.abort();
  }
}
