import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ReplyIcon } from "@primer/octicons-react";
import { Gamepad2, Play } from "lucide-react";
import cn from "classnames";
import SteamLogo from "@renderer/assets/steam-logo.svg?react";
import EpicLogo from "@renderer/assets/epic-integration-logo.svg?react";
import type { SocialGameInvite } from "@types";
import { type ChatMessage, type ChatMessageReply } from "../chat-message-groups";
import { CHAT_REPORT_EASE_OUT } from "../chat-report-check";
import { countFriendMessagesAfter, findFirstFriendMessageAfter } from "../chat-state";

export const electron = globalThis.electron as Electron;

export function ChatGameInviteCard({
  invite,
  fromMe,
}: Readonly<{ invite: SocialGameInvite; fromMe: boolean }>) {
  const [joining, setJoining] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const handleAccept = async () => {
    if (joining) return;
    setJoining(true);
    setStatusNote(null);
    try {
      const res = await electron.socialAcceptGameInvite(invite);
      if (res.launched) {
        setStatusNote(`Abrindo ${invite.gameTitle}...`);
      } else if (res.navigatedTo) {
        setStatusNote("Jogo não instalado neste dispositivo.");
      } else {
        setStatusNote("Jogo não encontrado na biblioteca local.");
      }
    } catch (err) {
      setStatusNote(
        err instanceof Error ? err.message : "Não foi possível entrar no jogo."
      );
    } finally {
      setJoining(false);
    }
  };

  return (
    <div
      className={cn("chat-window__invite-card", {
        "chat-window__invite-card--mine": fromMe,
      })}
    >
      <div className="chat-window__invite-card-header">
        <span
          className={cn(
            "chat-window__invite-card-provider",
            `chat-window__invite-card-provider--${invite.provider}`
          )}
        >
          {invite.provider === "steam" ? (
            <SteamLogo width={14} height={14} />
          ) : (
            <EpicLogo width={14} height={14} />
          )}
        </span>
        <div className="chat-window__invite-card-meta">
          <span className="chat-window__invite-card-label">
            <Gamepad2 size={12} />
            <span>{fromMe ? "Convite enviado" : "Convite para jogar"}</span>
          </span>
          <strong className="chat-window__invite-card-title">
            {invite.gameTitle}
          </strong>
        </div>
      </div>

      {statusNote && (
        <span className="chat-window__invite-card-status">{statusNote}</span>
      )}

      <div className="chat-window__invite-card-actions">
        <button
          type="button"
          className="chat-window__invite-card-join"
          disabled={joining}
          onClick={() => void handleAccept()}
        >
          <Play size={12} />
          <span>{joining ? "Entrando..." : "Entrar no jogo"}</span>
        </button>
      </div>
    </div>
  );
}

export interface ChatMessageListProps {
  friendId: string;
  messages: ChatMessage[];
  /** Messages that render without the entrance animation. */
  initialMessageIds: Set<string>;
  hasMoreBefore: boolean;
  friendName: string;
  /** False once the users can no longer message each other: no replies or reactions. */
  canReply: boolean;
  /** False for the official account: its announcements are not reportable. */
  canReport?: boolean;
  /** The message the composer is replying to, highlighted in the list. */
  replyToSeq: number | null;
  /** A new object scrolls to and flashes the message with that seq. */
  revealSeq: { seq: number } | null;
  onReply: (message: ChatMessage) => void;
  /** Sets the user's reaction on the message with `seq`; null removes it. */
  onReact: (seq: number, emoji: string | null) => void;
  onRetry: (clientNonce: string) => void;
  /** Drops a message that was not sent. */
  onRemove: (clientNonce: string) => void;
  onLoadOlder: () => void;
  onLoadThrough: (seq: number) => Promise<boolean>;
}

export const LOAD_OLDER_THRESHOLD_PX = 120;

export const JUMP_TO_LATEST_THRESHOLD_PX = 200;

export const MAX_NEW_MESSAGES_SHOWN = 99;

export const FLASH_DURATION_MS = 1_600;

export const REPORT_SENT_DURATION_MS = 3_000;

export const TOAST_SPRING = {
  type: "spring",
  stiffness: 420,
  damping: 34,
  mass: 0.75,
} as const;

export const TOAST_EXIT_SECONDS = 0.18;

export const TOAST_ICON_DELAY_SECONDS = 0.06;

export const TOAST_REDUCED_MOTION_SECONDS = 0.15;

export const TOAST_CHECK_DELAY_SECONDS = 0.16;

export const TOAST_HIDDEN = { opacity: 0, y: 22, scale: 0.96, filter: "blur(10px)" };

export const TOAST_SHOWN = { opacity: 1, y: 0, scale: 1, filter: "blur(0px)" };

export const TOAST_EXIT = {
  opacity: 0,
  y: 8,
  scale: 0.96,
  filter: "blur(8px)",
  transition: { duration: TOAST_EXIT_SECONDS, ease: CHAT_REPORT_EASE_OUT },
};

export const TOAST_ICON_SPRING = {
  type: "spring",
  stiffness: 500,
  damping: 28,
  delay: TOAST_ICON_DELAY_SECONDS,
} as const;

export const REACTION_BAR_CLEARANCE_PX = 56;

export const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const countNewMessages = (
  messages: ChatMessage[],
  awayFromId: string | null
) => (awayFromId === null ? 0 : countFriendMessagesAfter(messages, awayFromId));

export const findFirstNewId = (messages: ChatMessage[], newSinceId: string | null) =>
  newSinceId === null
    ? null
    : (findFirstFriendMessageAfter(messages, newSinceId)?.id ?? null);

export interface OpenImage {
  messageId: string;
  attachmentId: string;
}

export const findOpenImage = (messages: ChatMessage[], open: OpenImage | null) => {
  if (!open) return null;
  const message = messages.find((current) => current.id === open.messageId);
  if (!message || message.isHidden) return null;
  const attachment = message.attachments?.find(
    (current) => current.id === open.attachmentId
  );
  const src = attachment?.localUrl ?? attachment?.url;
  return src ? { message, src } : null;
};

export const getQuotedText = (
  quoted: NonNullable<ChatMessageReply["quoted"]>,
  t: TFunction<"chat_window">
) => {
  if (quoted.isHidden) return t("message_removed");
  if (quoted.text) return quoted.text;
  return quoted.attachmentCount
    ? t("quoted_images", { count: quoted.attachmentCount })
    : "";
};

export const getJumpLabel = (newMessageCount: number, t: TFunction<"chat_window">) =>
  newMessageCount > 0
    ? t("jump_to_new_messages", { count: newMessageCount })
    : t("jump_to_latest");

export interface ChatMessageQuoteProps {
  reply: ChatMessageReply;
  friendName: string;
  onJump: (seq: number) => void;
}

export function ChatMessageQuote({
  reply,
  friendName,
  onJump,
}: Readonly<ChatMessageQuoteProps>) {
  const { t } = useTranslation("chat_window");

  if (!reply.quoted) {
    return (
      <span className="chat-window__message-quote chat-window__message-quote--unavailable">
        {t("reply_unavailable")}
      </span>
    );
  }

  return (
    <button
      type="button"
      className="chat-window__message-quote"
      onClick={() => onJump(reply.seq)}
      title={t("jump_to_original")}
    >
      <span className="chat-window__message-quote-name">
        <ReplyIcon size={12} />
        {reply.quoted.fromMe ? t("you") : friendName}
      </span>
      <span
        className={cn("chat-window__message-quote-text", {
          "chat-window__message-quote-text--removed": reply.quoted.isHidden,
        })}
      >
        {getQuotedText(reply.quoted, t)}
      </span>
    </button>
  );
}
