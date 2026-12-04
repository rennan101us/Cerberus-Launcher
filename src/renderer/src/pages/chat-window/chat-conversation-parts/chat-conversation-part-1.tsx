import type { TFunction } from "i18next";
import { CHAT_ATTACHMENTS_PER_MESSAGE, type ChatDraftImage, type ChatDraftImageError } from "../chat-attachments";
import type { ChatSendCooldown } from "../chat-rate-limit";
import type { ChatConversation } from "../chat-types";
import type { ChatReactionErrorKind } from "../use-chat";

export const electron = globalThis.electron as Electron;

export const COMPOSER_MAX_HEIGHT = 110;

export const IMAGE_NOTE_DURATION_MS = 4_000;

export const hasFiles = (event: React.DragEvent) =>
  Array.from(event.dataTransfer.types).includes("Files");

export type ComposerHintKind = "info" | "typing" | "offline" | "error";

export const HINT_ROLES: Partial<Record<ComposerHintKind, "alert" | "status">> = {
  error: "alert",
  typing: "status",
};

export interface ComposerHintState {
  canSend: boolean;
  isRateLimited: boolean;
  reactionError: ChatReactionErrorKind | null;
  /** Why picked images were left out of the composer, if any were. */
  imageError: ChatDraftImageError | null;
  /** Characters over the length limit; null within it. */
  tooLongBy: number | null;
  isTyping: boolean;
  isFriendOnline: boolean;
  isEmpty: boolean;
  friendName: string;
}

export const getComposerHint = (
  state: ComposerHintState,
  t: TFunction<"chat_window">
): { kind: ComposerHintKind; text: string } | null => {
  const name = state.friendName;

  if (!state.canSend) {
    return { kind: "info", text: t("cannot_send_hint", { name }) };
  }
  if (state.isRateLimited) {
    return { kind: "error", text: t("rate_limited_hint") };
  }
  if (state.reactionError) {
    return {
      kind: "error",
      text:
        state.reactionError === "rate_limited"
          ? t("reaction_rate_limited_hint")
          : t("reaction_failed_hint"),
    };
  }
  if (state.imageError) {
    return {
      kind: "error",
      text:
        state.imageError === "too_many"
          ? t("image_error_too_many", { count: CHAT_ATTACHMENTS_PER_MESSAGE })
          : t(`image_error_${state.imageError}`),
    };
  }
  if (state.tooLongBy !== null) {
    return {
      kind: "error",
      text: t("message_too_long", { count: state.tooLongBy }),
    };
  }
  if (state.isTyping) return { kind: "typing", text: t("typing", { name }) };
  if (!state.isFriendOnline) {
    return { kind: "offline", text: t("offline_hint", { name }) };
  }
  if (state.isEmpty) return { kind: "info", text: t("enter_hint") };
  return null;
};

export interface ChatConversationViewProps {
  conversation: ChatConversation;
  /** Whether the server accepts images right now (the CHAT_IMAGES feature). */
  imagesEnabled: boolean;
  sendCooldown: ChatSendCooldown | null;
  /** Changes whenever the rate limit turns a send away. */
  sendRejections: number;
  onDraftChange: (draft: string) => void;
  onDraftImagesChange: (
    update: (images: ChatDraftImage[]) => ChatDraftImage[]
  ) => void;
  /** Images picked but not in the draft yet; reported even after unmount. */
  onPreparingImagesChange: (count: number) => void;
  onReplyChange: (replyToSeq: number | null) => void;
  onSend: (text: string) => void;
  /** Sets the user's reaction on the message with `seq`; null removes it. */
  onReact: (seq: number, emoji: string | null) => void;
  /** Why the user's last reaction change was not saved, if it wasn't. */
  reactionError: ChatReactionErrorKind | null;
  onRetry: (clientNonce: string) => void;
  /** Drops a message that was not sent. */
  onRemove: (clientNonce: string) => void;
  onLoadOlder: () => void;
  /** Resolves to whether the message with `seq` is loaded afterwards. */
  onLoadThrough: (seq: number) => Promise<boolean>;
  onReload: () => void;
}
