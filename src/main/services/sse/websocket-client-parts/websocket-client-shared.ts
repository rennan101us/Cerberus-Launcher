import type { IncomingMessage } from "node:http";
import { type ClientOptions, type RawData } from "ws";

export interface RealtimeEnvelopeBase {
  v: 1;
  eventId: string;
  publishedAt: number | string;
}

export type RealtimeEnvelope = RealtimeEnvelopeBase &
  (
    | {
        event: "friendRequest";
        payload: { invalidate: "friendRequests"; senderId?: string };
      }
    | {
        event: "friendGameSession";
        payload: {
          objectId: string;
          shop: string;
          friendId: string;
          displayName?: string;
          profileImageUrl?: string | null;
          gameTitle?: string | null;
        };
      }
    | {
        event: "friendPresence";
        payload: { friendId: string; isOnline: boolean; version: number };
      }
    | {
        event: "notification";
        payload: { invalidate: "notifications" };
      }
    | {
        event: "chatMessage";
        payload: {
          senderId: string;
          recipientId: string;
          seq: number;
          body: string;
          clientNonce: string;
          createdAt: string;
          replyToSeq?: number;
          replyTo?: {
            senderId: string;
            body: string;
            attachmentCount?: number;
          };
          attachments?: {
            id: string;
            contentType: "image/jpeg" | "image/png" | "image/gif";
            width: number;
            height: number;
            spoiler: boolean;
            url: string;
          }[];
        };
      }
    | {
        event: "chatMessageRejected";
        payload: {
          senderId: string;
          recipientId: string;
          clientNonce: string;
          reason: "blocked" | "failed";
        };
      }
    | {
        event: "chatTyping";
        payload: { senderId: string };
      }
    | {
        event: "chatReaction";
        payload: {
          senderId: string;
          recipientId: string;
          seq: number;
          emoji: string | null;
          updatedAt: string;
        };
      }
    | {
        event: "chatMessageHidden" | "chatMessageRestored";
        payload: { senderId: string; recipientId: string; seq: number };
      }
  );

export interface RealtimeToken {
  token: string;
  url: string;
  expiresIn?: number;
}

export interface RealtimeSocket {
  readyState: number;
  on(event: "open", listener: () => void): this;
  on(event: "message", listener: (data: RawData) => void): this;
  on(event: "ping" | "pong", listener: () => void): this;
  on(event: "error", listener: (error: Error) => void): this;
  on(event: "close", listener: (code: number, reason: Buffer) => void): this;
  on(
    event: "unexpected-response",
    listener: (request: unknown, response: IncomingMessage) => void
  ): this;
  ping(): void;
  close(code?: number, reason?: string): void;
  terminate(): void;
}

export interface RealtimeClientOptions {
  mintToken: (signal: AbortSignal) => Promise<RealtimeToken>;
  onEvent: (
    envelope: RealtimeEnvelope,
    signal: AbortSignal
  ) => void | Promise<void>;
  onReconnect: (signal: AbortSignal) => void;
  onEventFailure?: (signal: AbortSignal) => void;
  createSocket?: (url: string, options: ClientOptions) => RealtimeSocket;
  random?: () => number;
  now?: () => number;
  heartbeatIntervalMs?: number;
  shouldStop?: (error: unknown) => boolean;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  log?: {
    info(message: string): void;
    warn(message: string): void;
    error(message: string, error?: unknown): void;
  };
}

export interface AttemptResult {
  connected: boolean;
  retryAfterMs: number | null;
  serverDrain: boolean;
}

export const TERMINAL_ATTEMPT = Symbol("terminal-attempt");

export const INITIAL_RECONNECT_DELAY_MS = 1_000;

export const MAX_RECONNECT_DELAY_MS = 30_000;

export const DROPPED_CONNECTION_SPREAD_MS = 30_000;

export const RESUME_RECONNECT_SPREAD_MS = 5_000;

export const MIN_RANDOMIZED_DELAY_MS = 250;

export const TOKEN_EXPIRY_SKEW_MS = 30_000;

export const MAX_SEEN_EVENT_IDS = 1_000;

export const SERVICE_RESTART_CLOSE = 1_012;

export const TRY_AGAIN_LATER_CLOSE = 1_013;

export const HANDSHAKE_TIMEOUT_MS = 15_000;

export const DEFAULT_HEARTBEAT_INTERVAL_MS = 30_000;

export const fullJitterDelay = (
  attempt: number,
  random: () => number = Math.random
) => {
  const cap = Math.min(
    INITIAL_RECONNECT_DELAY_MS * 2 ** Math.max(0, attempt - 1),
    MAX_RECONNECT_DELAY_MS
  );

  return Math.floor(random() * cap);
};

export const parseRetryAfter = (
  value: string | string[] | undefined,
  now = Date.now()
) => {
  const retryAfter = Array.isArray(value) ? value[0] : value;
  if (!retryAfter) return null;

  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;

  const date = Date.parse(retryAfter);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
};

export const isValidPublishedAt = (publishedAt: unknown) =>
  (typeof publishedAt === "number" && Number.isFinite(publishedAt)) ||
  (typeof publishedAt === "string" &&
    publishedAt.length > 0 &&
    !Number.isNaN(Date.parse(publishedAt)));

export const isValidChatReply = (payload: Record<string, unknown>) => {
  const { replyToSeq, replyTo } = payload;
  if (replyToSeq === undefined && replyTo === undefined) return true;

  return (
    typeof replyToSeq === "number" &&
    Number.isSafeInteger(replyToSeq) &&
    replyToSeq > 0 &&
    (replyTo === undefined ||
      (typeof replyTo === "object" &&
        replyTo !== null &&
        typeof (replyTo as Record<string, unknown>).senderId === "string" &&
        typeof (replyTo as Record<string, unknown>).body === "string" &&
        isOptionalCount((replyTo as Record<string, unknown>).attachmentCount)))
  );
};

export const isOptionalCount = (value: unknown) =>
  value === undefined ||
  (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);

export const CHAT_ATTACHMENT_CONTENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
]);

export const isPositiveSize = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

export const isValidChatAttachment = (value: unknown) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const attachment = value as Record<string, unknown>;
  return (
    typeof attachment.id === "string" &&
    attachment.id.length > 0 &&
    CHAT_ATTACHMENT_CONTENT_TYPES.has(attachment.contentType as string) &&
    isPositiveSize(attachment.width) &&
    isPositiveSize(attachment.height) &&
    typeof attachment.spoiler === "boolean" &&
    typeof attachment.url === "string" &&
    attachment.url.length > 0
  );
};

export const isValidChatContent = (payload: Record<string, unknown>) => {
  const { body, attachments } = payload;
  if (typeof body !== "string") return false;
  if (attachments === undefined) return true;

  return (
    Array.isArray(attachments) &&
    attachments.length > 0 &&
    attachments.every(isValidChatAttachment)
  );
};

export const isValidEnvelopePayload = (
  event: unknown,
  payload: Record<string, unknown>
) => {
  switch (event) {
    case "friendRequest":
      return (
        payload.invalidate === "friendRequests" &&
        (payload.senderId === undefined || typeof payload.senderId === "string")
      );
    case "friendGameSession":
      return (
        typeof payload.objectId === "string" &&
        typeof payload.shop === "string" &&
        typeof payload.friendId === "string"
      );
    case "friendPresence":
      return (
        typeof payload.friendId === "string" &&
        typeof payload.isOnline === "boolean" &&
        typeof payload.version === "number" &&
        Number.isInteger(payload.version) &&
        payload.version > 0
      );
    case "notification":
      return payload.invalidate === "notifications";
    case "chatMessage":
      return (
        typeof payload.senderId === "string" &&
        typeof payload.recipientId === "string" &&
        typeof payload.seq === "number" &&
        Number.isSafeInteger(payload.seq) &&
        payload.seq > 0 &&
        isValidChatContent(payload) &&
        typeof payload.clientNonce === "string" &&
        typeof payload.createdAt === "string" &&
        !Number.isNaN(Date.parse(payload.createdAt)) &&
        isValidChatReply(payload)
      );
    case "chatMessageRejected":
      return (
        typeof payload.senderId === "string" &&
        typeof payload.recipientId === "string" &&
        typeof payload.clientNonce === "string" &&
        payload.clientNonce.length > 0 &&
        (payload.reason === "blocked" || payload.reason === "failed")
      );
    case "chatTyping":
      return typeof payload.senderId === "string";
    case "chatReaction":
      return (
        typeof payload.senderId === "string" &&
        typeof payload.recipientId === "string" &&
        typeof payload.seq === "number" &&
        Number.isSafeInteger(payload.seq) &&
        payload.seq > 0 &&
        (payload.emoji === null ||
          (typeof payload.emoji === "string" && payload.emoji.length > 0)) &&
        typeof payload.updatedAt === "string" &&
        !Number.isNaN(Date.parse(payload.updatedAt))
      );
    case "chatMessageHidden":
    case "chatMessageRestored":
      return (
        typeof payload.senderId === "string" &&
        typeof payload.recipientId === "string" &&
        typeof payload.seq === "number" &&
        Number.isSafeInteger(payload.seq) &&
        payload.seq > 0
      );
    case "screenshotModerated":
      return (
        typeof payload.screenshotId === "string" &&
        payload.screenshotId.length > 0 &&
        (payload.moderationStatus === "APPROVED" ||
          payload.moderationStatus === "BLOCKED") &&
        (payload.moderationReason === null ||
          typeof payload.moderationReason === "string")
      );
    default:
      return false;
  }
};

export const parseRealtimeEnvelope = (
  data: RawData | string
): RealtimeEnvelope | null => {
  try {
    const value = JSON.parse(
      typeof data === "string" ? data : data.toString()
    ) as unknown;

    if (!value || typeof value !== "object" || Array.isArray(value))
      return null;

    const envelope = value as Record<string, unknown>;
    if (
      envelope.v !== 1 ||
      typeof envelope.eventId !== "string" ||
      envelope.eventId.length === 0 ||
      !envelope.payload ||
      typeof envelope.payload !== "object" ||
      Array.isArray(envelope.payload) ||
      !isValidPublishedAt(envelope.publishedAt)
    ) {
      return null;
    }

    const payload = envelope.payload as Record<string, unknown>;
    if (!isValidEnvelopePayload(envelope.event, payload)) return null;

    return envelope as unknown as RealtimeEnvelope;
  } catch {
    return null;
  }
};

export const retryHintFromCloseReason = (reason: Buffer) => {
  try {
    const hint = JSON.parse(reason.toString()) as {
      retryAfterMs?: unknown;
      retryAfterSeconds?: unknown;
    };
    if (typeof hint.retryAfterMs === "number" && hint.retryAfterMs >= 0) {
      return hint.retryAfterMs;
    }
    if (
      typeof hint.retryAfterSeconds === "number" &&
      hint.retryAfterSeconds >= 0
    ) {
      return hint.retryAfterSeconds * 1_000;
    }
  } catch {
    return null;
  }

  return null;
};
