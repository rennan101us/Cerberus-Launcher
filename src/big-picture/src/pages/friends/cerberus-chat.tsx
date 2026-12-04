import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ImageIcon,
  MicrophoneIcon,
  PaperPlaneTiltIcon,
  PlayIcon,
  StopIcon,
  TrashIcon,
  XIcon,
} from "@phosphor-icons/react";
import type { CerberusActionCard, CerberusAgentMessage } from "@types";
import cerberusIdleSvg from "@renderer/assets/Cerberus_Neutral_Idle_Motion.svg?url";
import { CerberusMarkdownRenderer } from "@renderer/pages/chat-window/cerberus-markdown-renderer";
import {
  CerberusSlashCommandsMenu,
  filterSlashCommands,
  type CerberusSlashCommandItem,
} from "@renderer/pages/chat-window/cerberus-slash-commands-menu";
import { Button, HorizontalFocusGroup, Input, Typography } from "../../components";
import { useBigPictureToast } from "../../hooks";
import "./cerberus-chat.scss";

const HISTORY_KEY = "cerberus:agent:chat-history";

function readFallbackHistory(): CerberusAgentMessage[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((m) => m && typeof m.content === "string")
      : [];
  } catch {
    return [];
  }
}

function readImageAsDataUrl(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    if (!file.type.startsWith("image/")) {
      resolve(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export function BpCerberusChat() {
  const { showErrorToast, showSuccessToast } = useBigPictureToast();
  const [messages, setMessages] = useState<CerberusAgentMessage[]>(() =>
    readFallbackHistory()
  );
  const [draft, setDraft] = useState("");
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [slashSelectedIndex, setSlashSelectedIndex] = useState(0);
  const activeRequestIdRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const matchingSlashCommands = useMemo(() => {
    if (slashDismissed) return [];
    return filterSlashCommands(draft);
  }, [draft, slashDismissed]);

  useEffect(() => {
    let active = true;
    window.electron?.getAgentSession?.().then((snap) => {
      if (!active || !snap) return;
      if (Array.isArray(snap.messages)) setMessages(snap.messages);
      setSending(Boolean(snap.isProcessing));
    }).catch(() => {});

    const unsub = window.electron?.onAgentSessionUpdated?.((snap) => {
      if (!active || !snap) return;
      if (Array.isArray(snap.messages)) {
        setMessages(snap.messages);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(snap.messages.slice(-80)));
        } catch {}
      }
      setSending(Boolean(snap.isProcessing));
    });
    return () => {
      active = false;
      unsub?.();
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  const handleSelectSlashCommand = useCallback((cmd: CerberusSlashCommandItem) => {
    setDraft(`${cmd.command} `);
    setSlashDismissed(true);
  }, []);

  const handleToggleSlashMenu = useCallback(() => {
    if (matchingSlashCommands.length > 0) {
      setSlashDismissed(true);
      if (draft.trim() === "/") setDraft("");
    } else {
      setSlashDismissed(false);
      setSlashSelectedIndex(0);
      if (!draft.startsWith("/")) setDraft("/");
    }
  }, [draft, matchingSlashCommands.length]);

  const handleActionCardClick = useCallback(
    async (card: CerberusActionCard) => {
      const data = card.data || {};
      const ytId =
        data.youtubeId ||
        (/[?&]v=([a-zA-Z0-9_-]{11})/.exec(data.youtubeUrl || data.url || "")?.[1] ??
          null);
      if (ytId) {
        void window.electron?.openPipVideo?.(ytId, card.title);
        return;
      }
      if (data.actionName) {
        const res = await window.electron
          ?.executeAgentAction?.(data.actionName, data.actionPayload)
          .catch(() => ({ ok: false, message: "Falha ao executar ação." }));
        if (res?.ok && res.message) showSuccessToast(res.message);
        else if (res && !res.ok) showErrorToast(res.message || "Falha ao executar ação.");
        return;
      }
      if (data.url) {
        void window.electron?.browser?.openTab?.(data.url);
      }
    },
    [showErrorToast, showSuccessToast]
  );

  const handleSend = useCallback(async () => {
    const text = draft.trim();
    if ((!text && !attachedImage) || sending) return;
    const requestId = `bp-${Date.now()}`;
    activeRequestIdRef.current = requestId;
    const imageBase64 = attachedImage || undefined;
    setDraft("");
    setAttachedImage(null);
    setSlashDismissed(false);
    setSending(true);
    try {
      const reply = await window.electron?.sendAgentMessage?.({
        message: text,
        channel: "chat",
        imageBase64,
        requestId,
      });
      if (reply?.autoOpenPipVideoId) {
        void window.electron?.openPipVideo?.(reply.autoOpenPipVideoId).catch(() => {});
      }
    } catch {
      showErrorToast("Erro ao enviar mensagem para a Cerberus");
    } finally {
      if (activeRequestIdRef.current === requestId) activeRequestIdRef.current = null;
      setSending(false);
    }
  }, [attachedImage, draft, sending, showErrorToast]);

  const handleStop = useCallback(async () => {
    const id = activeRequestIdRef.current;
    if (id) {
      await window.electron?.stopAgentRequest?.(id).catch(() => {});
      activeRequestIdRef.current = null;
    }
    setSending(false);
  }, []);

  const handleClear = useCallback(async () => {
    await window.electron?.clearAgentChat?.().catch(() => {});
    setMessages([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {}
    showSuccessToast("Conversa com a Cerberus limpa");
  }, [showSuccessToast]);

  const handlePaste = useCallback(async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((i) => i.type.startsWith("image/"));
    if (!imgItem) return;
    const file = imgItem.getAsFile();
    if (!file) return;
    const dataUrl = await readImageAsDataUrl(file);
    if (dataUrl) setAttachedImage(dataUrl);
  }, []);

  return (
    <div className="bp-cerberus-chat" onPaste={(e) => void handlePaste(e)}>
      <div className="bp-cerberus-chat__messages">
        {messages.length === 0 ? (
          <Typography color="secondary">
            Mande uma mensagem, cole um print ou digite &quot;/&quot; para comandos da Cerberus.
          </Typography>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`bp-cerberus-chat__row bp-cerberus-chat__row--${msg.role}`}>
              {msg.role === "assistant" ? (
                <div className="bp-cerberus-chat__avatar">
                  <img src={cerberusIdleSvg} alt="Cerberus" draggable={false} />
                </div>
              ) : null}
              <div className={`bp-cerberus-chat__bubble bp-cerberus-chat__bubble--${msg.role}`}>
                {msg.imageUrl ? (
                  <img
                    src={msg.imageUrl}
                    alt="Anexo"
                    style={{ maxWidth: 260, borderRadius: 8, marginBottom: 8, display: "block" }}
                  />
                ) : null}
                <CerberusMarkdownRenderer content={msg.content} />
                {msg.actionCards && msg.actionCards.length > 0 ? (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginTop: 12 }}>
                    {msg.actionCards.map((card, cIdx) => {
                      const ytId = card.data?.youtubeId || (/[?&]v=([a-zA-Z0-9_-]{11})/.exec(card.data?.url || "")?.[1] ?? null);
                      const thumb = card.data?.thumbnailUrl || (ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : null);
                      return (
                        <button
                          key={`${msg.id}-card-${cIdx}`}
                          type="button"
                          onClick={() => void handleActionCardClick(card)}
                          style={{ textAlign: "left", padding: 10, borderRadius: 10, border: "1px solid rgba(255,255,255,0.12)", background: "rgba(255,255,255,0.05)", color: "#fff", cursor: "pointer", display: "flex", flexDirection: "column", gap: 6 }}
                        >
                          {thumb ? (
                            <img src={thumb} alt={card.title} style={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", borderRadius: 8 }} />
                          ) : null}
                          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600 }}>
                            {ytId ? <PlayIcon size={15} weight="fill" style={{ color: "var(--bp-highlight)", flexShrink: 0 }} /> : null}
                            <span>{card.title}</span>
                          </div>
                          {card.data?.description ? (
                            <span style={{ fontSize: 12, opacity: 0.78 }}>{card.data.description}</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      <div style={{ position: "relative" }}>
        {attachedImage ? (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, marginBottom: 8, padding: 6, borderRadius: 8, background: "rgba(255,255,255,0.08)" }}>
            <img src={attachedImage} alt="Preview" style={{ height: 48, borderRadius: 6 }} />
            <Button focusId="bp-cerberus-chat-remove-img" variant="secondary" size="icon" onClick={() => setAttachedImage(null)}>
              <XIcon size={14} />
            </Button>
          </div>
        ) : null}
        {matchingSlashCommands.length > 0 ? (
          <CerberusSlashCommandsMenu
            commands={matchingSlashCommands}
            selectedIndex={Math.min(slashSelectedIndex, Math.max(0, matchingSlashCommands.length - 1))}
            onSelect={handleSelectSlashCommand}
            onHoverIndex={setSlashSelectedIndex}
          />
        ) : null}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) {
              const dataUrl = await readImageAsDataUrl(file);
              if (dataUrl) setAttachedImage(dataUrl);
            }
            e.target.value = "";
          }}
        />

        <HorizontalFocusGroup regionId="bp-cerberus-chat-composer" className="bp-cerberus-chat__composer">
          <Button focusId="bp-cerberus-chat-slash" variant="secondary" size="icon" onClick={handleToggleSlashMenu}>
            /
          </Button>
          <Button focusId="bp-cerberus-chat-image" variant="secondary" size="icon" onClick={() => fileInputRef.current?.click()}>
            <ImageIcon size={16} />
          </Button>
          <Button focusId="bp-cerberus-chat-voice" variant="secondary" size="icon" onClick={() => void window.electron?.triggerAgentWakeShortcut?.()}>
            <MicrophoneIcon size={16} />
          </Button>
          <div className="bp-cerberus-chat__input-wrap">
            <Input
              focusId="bp-cerberus-chat-input"
              placeholder='Digite uma mensagem, cole um print ou "/" para comandos...'
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setSlashDismissed(false);
                setSlashSelectedIndex(0);
              }}
              onKeyDown={(e) => {
                if (matchingSlashCommands.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSlashSelectedIndex((prev) => (prev + 1) % matchingSlashCommands.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSlashSelectedIndex((prev) => (prev - 1 + matchingSlashCommands.length) % matchingSlashCommands.length);
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setSlashDismissed(true);
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
            />
          </div>
          {sending ? (
            <Button focusId="bp-cerberus-chat-stop" variant="secondary" size="small" icon={<StopIcon size={16} weight="fill" />} onClick={() => void handleStop()}>
              Parar
            </Button>
          ) : (
            <Button focusId="bp-cerberus-chat-send" variant="primary" size="small" icon={<PaperPlaneTiltIcon size={16} weight="fill" />} onClick={() => void handleSend()}>
              Enviar
            </Button>
          )}
          <Button focusId="bp-cerberus-chat-clear" variant="secondary" size="icon" onClick={() => void handleClear()}>
            <TrashIcon size={16} />
          </Button>
        </HorizontalFocusGroup>
      </div>
    </div>
  );
}
