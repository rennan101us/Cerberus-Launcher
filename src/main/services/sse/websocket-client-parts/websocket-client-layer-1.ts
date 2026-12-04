import WebSocket from "ws";
import { TOKEN_EXPIRY_SKEW_MS, DEFAULT_HEARTBEAT_INTERVAL_MS } from "./websocket-client-shared";
import type { RealtimeSocket, RealtimeClientOptions } from "./websocket-client-shared";

export class RealtimeWebSocketClientLayer1 {
  protected epoch = 0;

  protected masterAbort: AbortController | null = null;

  protected socket: RealtimeSocket | null = null;

  protected currentAttemptAbort: AbortController | null = null;

  protected sleepAbort: AbortController | null = null;

  protected forceReconnectRequested = false;

  protected cachedToken: {
    value: string;
    url: string;
    expiresAt: number;
  } | null = null;

  protected readonly seenEventIds = new Set<string>();

  protected readonly pendingEventIds = new Set<string>();

  protected readonly highestPresenceVersion = new Map<string, number>();

  protected readonly random: () => number;

  protected readonly now: () => number;

  protected readonly createSocket: NonNullable<
    RealtimeClientOptions["createSocket"]
  >;

  protected readonly heartbeatIntervalMs: number;

  protected readonly log: NonNullable<RealtimeClientOptions["log"]>;

  constructor(protected readonly options: RealtimeClientOptions) {
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
    this.createSocket =
      options.createSocket ??
      ((url, socketOptions) => new WebSocket(url, socketOptions));
    this.heartbeatIntervalMs =
      options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
    this.log = options.log ?? console;
  }

  protected stop(clearSession: boolean) {
    this.epoch++;
    this.masterAbort?.abort();
    this.masterAbort = null;
    this.forceReconnectRequested = false;
    this.currentAttemptAbort?.abort();
    this.currentAttemptAbort = null;
    this.socket?.terminate();
    this.socket = null;
    this.sleepAbort?.abort();
    this.sleepAbort = null;
    this.pendingEventIds.clear();

    if (clearSession) {
      this.cachedToken = null;
      this.seenEventIds.clear();
      this.highestPresenceVersion.clear();
    }
  }

  protected sleep(ms: number, signal: AbortSignal) {
    return new Promise<void>((resolve) => {
      if (signal.aborted) return resolve();

      const onAbort = () => {
        clearTimeout(timeout);
        resolve();
      };
      const timeout = setTimeout(() => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      signal.addEventListener("abort", onAbort, { once: true });
    });
  }

  protected async wait(ms: number, signal: AbortSignal) {
    const sleepAbort = new AbortController();
    const abortSleep = () => sleepAbort.abort();
    signal.addEventListener("abort", abortSleep, { once: true });
    this.sleepAbort = sleepAbort;

    await (this.options.sleep?.(ms, sleepAbort.signal) ??
      this.sleep(ms, sleepAbort.signal));

    signal.removeEventListener("abort", abortSleep);
    if (this.sleepAbort === sleepAbort) this.sleepAbort = null;
  }

  protected abortable<T>(promise: Promise<T>, signal: AbortSignal) {
    return new Promise<T>((resolve, reject) => {
      if (signal.aborted) {
        reject(new DOMException("Realtime attempt aborted", "AbortError"));
        return;
      }

      const onAbort = () =>
        reject(new DOMException("Realtime attempt aborted", "AbortError"));
      signal.addEventListener("abort", onAbort, { once: true });
      promise.then(resolve, reject).finally(() => {
        signal.removeEventListener("abort", onAbort);
      });
    });
  }

  protected readJwtExpiration(token: string) {
    try {
      const payload = JSON.parse(
        Buffer.from(token.split(".")[1], "base64url").toString()
      ) as { exp?: unknown };
      return typeof payload.exp === "number" ? payload.exp * 1_000 : null;
    } catch {
      return null;
    }
  }

  protected async getToken(epoch: number, signal: AbortSignal) {
    if (
      this.cachedToken &&
      this.cachedToken.expiresAt - TOKEN_EXPIRY_SKEW_MS > this.now()
    ) {
      return this.cachedToken;
    }

    const { token, url, expiresIn } = await this.abortable(
      this.options.mintToken(signal),
      signal
    );
    if (signal.aborted || epoch !== this.epoch) return null;

    if (!url) throw new Error("Realtime token response omitted URL");
    const expiresAt =
      this.readJwtExpiration(token) ??
      (typeof expiresIn === "number" && expiresIn > 0
        ? this.now() + expiresIn * 1_000
        : this.now());

    this.cachedToken = { value: token, url, expiresAt };
    return this.cachedToken;
  }
}
