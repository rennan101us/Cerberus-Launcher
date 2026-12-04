import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { PaperAirplaneIcon, XIcon, ImageIcon, TrashIcon, UnmuteIcon } from "@primer/octicons-react";
import type { CerberusAgentMessage, CerberusAgentConfig } from "@types";
import { placeAgentReply } from "../place-agent-reply";
import { CerberusAgentMessageItem } from "../cerberus-agent-message-item";
import { CerberusSlashCommandsMenu, filterSlashCommands, type CerberusSlashCommandItem } from "../cerberus-slash-commands-menu";
import { useCerberusVoiceCall } from "../use-cerberus-voice-call";
import "../cerberus-agent-chat-view.scss";
import { loadStoredMessages, electron, WELCOME_MESSAGE, StopSquareSvg, MicSvg } from "./cerberus-agent-chat-view-part-1";

export function CerberusAgentChatView() {
  const [messages, setMessages] = useState<CerberusAgentMessage[]>(loadStoredMessages);
  const [inputValue, setInputValue] = useState("");
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [agentConfig, setAgentConfig] = useState<CerberusAgentConfig | null>(null);
  const [voiceActive, setVoiceActive] = useState<boolean>(true);
  const [isPinned, setIsPinned] = useState<boolean>(() => {
    const saved = localStorage.getItem("cerberus:agent:is-pinned");
    return saved !== null ? saved === "true" : true;
  });
  const [slashSelectedIndex, setSlashSelectedIndex] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [, setIsFloatingLayout] = useState(() =>
    document.body.classList.contains("chat-floating-transparent")
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const conversationVersion = useRef(0);
  const pendingRequests = useRef(new Map<string, () => void>());
  const dragDepthRef = useRef(0);

  const matchingSlashCommands = useMemo(() => {
    if (slashDismissed) return [];
    return filterSlashCommands(inputValue);
  }, [inputValue, slashDismissed]);

  const {
    isRecording,
    isPlayingAudio,
    isVoiceCallActive,
    isVoiceCallActiveRef,
    stopAudio,
    playNeuralSpeech,
    enqueueProactiveSpeech,
    startThinkingFeedback,
    startVoiceRecording,
    stopVoiceRecording,
    toggleVoiceCall,
  } = useCerberusVoiceCall({
    agentConfig,
    isProcessingExternal: isProcessing,
    requireWakeWordInCall: false,
    onVoiceRecorded: async (audioBase64, browserTranscript) => {
      await handleSend(browserTranscript || "", audioBase64, true);
    },
  });

  useEffect(() => {
    const currentState = isPlayingAudio
      ? "speaking"
      : isProcessing
        ? "thinking"
        : (isRecording || isVoiceCallActive)
          ? "listening"
          : "idle";
    window.dispatchEvent(
      new CustomEvent("cerberus:agent-state-changed", { detail: currentState })
    );
  }, [isPlayingAudio, isProcessing, isRecording, isVoiceCallActive]);

  useEffect(() => {
    const unsubscribeWake = electron.onAgentWakeShortcut?.(() => {
      toggleVoiceCall();
    });
    return () => {
      unsubscribeWake?.();
    };
  }, [toggleVoiceCall]);

  useEffect(() => {
    electron.getAgentConfig?.().then((cfg: CerberusAgentConfig) => {
      if (cfg) {
        setAgentConfig(cfg);
        if (typeof cfg.voiceEnabled === "boolean") {
          setVoiceActive(cfg.voiceEnabled);
        }
      }
    }).catch(() => {});

    const onConfigUpdated = (cfg: CerberusAgentConfig) => {
      if (cfg) {
        setAgentConfig(cfg);
        if (typeof cfg.voiceEnabled === "boolean") {
          setVoiceActive(cfg.voiceEnabled);
        }
      }
    };

    const cleanupIpc = electron.onAgentConfigUpdated?.(onConfigUpdated);
    const onCustomConfigUpdated = (e: Event) => {
      const custom = e as CustomEvent<CerberusAgentConfig>;
      if (custom.detail) onConfigUpdated(custom.detail);
    };
    const onVoiceToggled = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      if (typeof custom.detail === "boolean") {
        setVoiceActive(custom.detail);
        setAgentConfig((prev) => (prev ? { ...prev, voiceEnabled: custom.detail } : ({ voiceEnabled: custom.detail } as any)));
      }
    };
    const onPinToggled = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      if (typeof custom.detail === "boolean") setIsPinned(custom.detail);
    };
    const onLayoutChanged = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      if (typeof custom.detail === "boolean") setIsFloatingLayout(custom.detail);
    };

    window.addEventListener("cerberus:agent-config-updated", onCustomConfigUpdated);
    window.addEventListener("cerberus:voice-toggled", onVoiceToggled);
    window.addEventListener("cerberus:pin-toggled", onPinToggled);
    window.addEventListener("cerberus:chat-layout-changed", onLayoutChanged);
    return () => {
      cleanupIpc?.();
      window.removeEventListener("cerberus:agent-config-updated", onCustomConfigUpdated);
      window.removeEventListener("cerberus:voice-toggled", onVoiceToggled);
      window.removeEventListener("cerberus:pin-toggled", onPinToggled);
      window.removeEventListener("cerberus:chat-layout-changed", onLayoutChanged);
    };
  }, []);

  useEffect(() => {
    let active = true;
    electron.getAgentSession?.().then((snap: { messages?: CerberusAgentMessage[] }) => {
      if (!active || !snap?.messages?.length) return;
      setMessages((prev) => {
        const merged = [...prev];
        for (const incoming of snap.messages!) {
          if (!merged.some((m) => m.id === incoming.id)) {
            merged.push(incoming);
          }
        }
        return merged.slice(-80);
      });
    }).catch(() => {});

    const unsubSession = electron.onAgentSessionUpdated?.(
      (snap: { messages?: CerberusAgentMessage[]; isProcessing?: boolean }) => {
        if (!active || !snap) return;
        if (Array.isArray(snap.messages) && snap.messages.length === 0) {
          setMessages([WELCOME_MESSAGE]);
          return;
        }
        if (Array.isArray(snap.messages) && snap.messages.length > 0) {
          setMessages((prev) => {
            const byId = new Map(prev.map((m) => [m.id, m]));
            for (const incoming of snap.messages!) {
              byId.set(incoming.id, incoming);
            }
            const next = Array.from(byId.values()).sort(
              (a, b) => (a.timestamp || 0) - (b.timestamp || 0)
            );
            return next.slice(-80);
          });
        }
      }
    );
    return () => {
      active = false;
      unsubSession?.();
    };
  }, []);

  useEffect(() => {
    try {
      if (isPinned) {
        localStorage.setItem("cerberus:agent:chat-history", JSON.stringify(messages));
      } else {
        localStorage.removeItem("cerberus:agent:chat-history");
      }
    } catch {}
  }, [messages, isPinned]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, isProcessing]);

  useEffect(() => window.electron.onAgentProactiveSpeech?.(({ text, id }) => {
    if (!text) return;
    const eventId = id || crypto.randomUUID();
    setMessages((previous) => previous.some((message) => message.id === eventId) ? previous : [
      ...previous, { id: eventId, role: "assistant", content: text, timestamp: Date.now() },
    ]);
    if (isVoiceCallActiveRef.current) void enqueueProactiveSpeech(text, eventId);
  }), [enqueueProactiveSpeech, isVoiceCallActiveRef]);

  const stopCurrentRequest = () => {
    const current = Array.from(pendingRequests.current.entries()).at(-1);
    if (!current) return;
    const [id, stop] = current;
    stop();
    stopAudio();
    void window.electron.stopAgentRequest(id).catch(() => undefined);
    setMessages((previous) => placeAgentReply(previous, id, {
      id: crypto.randomUUID(), role: "assistant", timestamp: Date.now(),
      content: agentConfig?.language === "en-GB" ? "Request stopped." : "Pedido cancelado.",
    }));
  };

  const toggleFloatingLayout = () => {
    window.dispatchEvent(new CustomEvent("cerberus:toggle-chat-layout"));
  };

  const handleClearChat = () => {
    conversationVersion.current++;
    pendingRequests.current.clear();
    stopAudio();
    setIsProcessing(false);
    setMessages([WELCOME_MESSAGE]);
    void window.electron.clearAgentChat().catch(() => undefined);
    if (isPinned) {
      try {
        localStorage.setItem("cerberus:agent:chat-history", JSON.stringify([WELCOME_MESSAGE]));
      } catch {}
    }
  };

  const handleSelectSlashCommand = (cmd: CerberusSlashCommandItem) => {
    if (cmd.localAction === "clear") {
      setInputValue("");
      handleClearChat();
      return;
    }
    if (cmd.localAction === "toggle-layout") {
      setInputValue("");
      toggleFloatingLayout();
      return;
    }
    if (cmd.requiresArg) {
      setInputValue(`${cmd.command} `);
      setSlashDismissed(false);
      setSlashSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 0);
      return;
    }
    setInputValue("");
    void handleSend(cmd.command);
  };

  const handleSend = async (overrideText?: string, audioBase64?: string, isVoice = false) => {
    const textToSend = (overrideText ?? inputValue).trim();
    const imageToSend = attachedImage;
    if (!textToSend && !audioBase64 && !imageToSend) return;

    if (/^\/(limpar|clear)$/i.test(textToSend)) {
      setInputValue("");
      handleClearChat();
      return;
    }
    if (/^\/(flutuante|layout)$/i.test(textToSend)) {
      setInputValue("");
      toggleFloatingLayout();
      return;
    }

    const version = conversationVersion.current;
    const userMsg: CerberusAgentMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: textToSend || (audioBase64 ? "[Falando com a Cerberus...]" : "[Imagem de gameplay enviada]"),
      imageUrl: imageToSend || undefined,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputValue("");
    setAttachedImage(null);
    setIsProcessing(true);
    let finished = false;
    const finish = () => {
      if (finished || version !== conversationVersion.current) return;
      finished = true;
      pendingRequests.current.delete(userMsg.id);
      setIsProcessing(pendingRequests.current.size > 0);
    };

    const isVoiceInteraction = Boolean(isVoice || isVoiceCallActiveRef.current);
    const stopThinking = isVoiceInteraction
      ? startThinkingFeedback(textToSend || "")
      : () => {};
    pendingRequests.current.set(userMsg.id, () => {
      stopThinking();
      finish();
    });

    try {
      const response: CerberusAgentMessage = await electron.sendAgentMessage({
        message: textToSend,
        requestId: userMsg.id,
        audioBase64,
        imageBase64: imageToSend || undefined,
        isVoice: isVoiceInteraction,
      });

      stopThinking();

      if (finished || version !== conversationVersion.current) return;
      if (response.content || response.actionCards?.length || response.prepareTask) {
        setMessages((prev) => placeAgentReply(prev, userMsg.id, response));
      }
      finish();

      if (response.autoOpenPipVideoId) {
        void electron.openPipVideo?.(response.autoOpenPipVideoId, "Walkthrough Cerberus");
      }

      // Sempre responde por voz quando o usuário falou por voz, está em Conversa por Voz, ou voz automática está ativa
      const shouldSpeak = isVoice || isVoiceCallActiveRef.current || voiceActive || agentConfig?.voiceEnabled;
      if (shouldSpeak && response.content) {
        await playNeuralSpeech(response.content, response.id);
      }


    } catch {
      stopThinking();
      if (finished || version !== conversationVersion.current) return;
      finish();
      setMessages((prev) => placeAgentReply(prev, userMsg.id, {
        id: crypto.randomUUID(),
        role: "assistant",
        content: "Houve um erro ao processar sua solicitação. Verifique suas chaves de API nas configurações.",
        timestamp: Date.now(),
      }));
    }
  };

  const processImageFile = useCallback((file: File) => {
    const isImageMime = file.type.startsWith("image/");
    const isImageExt = /\.(png|jpe?g|webp|bmp|gif|tiff|svg)$/i.test(file.name);
    if (!isImageMime && !isImageExt) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      if (result) setAttachedImage(result);
    };
    reader.readAsDataURL(file);
  }, []);

  useEffect(() => {
    let windowDragDepth = 0;

    const onWindowDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      windowDragDepth++;
      document.body.classList.add("cerberus-dragging-files");
      setIsDraggingOver(true);
    };

    const onWindowDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = "copy";
      }
      setIsDraggingOver(true);
    };

    const onWindowDragLeave = (e: DragEvent) => {
      e.preventDefault();
      windowDragDepth = Math.max(0, windowDragDepth - 1);
      if (windowDragDepth === 0) {
        document.body.classList.remove("cerberus-dragging-files");
        setIsDraggingOver(false);
      }
    };

    const onWindowDrop = (e: DragEvent) => {
      e.preventDefault();
      windowDragDepth = 0;
      document.body.classList.remove("cerberus-dragging-files");
      setIsDraggingOver(false);
      const files = Array.from(e.dataTransfer?.files || []);
      const file = files[0] || e.dataTransfer?.items?.[0]?.getAsFile();
      if (file) {
        processImageFile(file);
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            processImageFile(file);
            break;
          }
        }
      }
    };

    window.addEventListener("dragenter", onWindowDragEnter);
    window.addEventListener("dragover", onWindowDragOver);
    window.addEventListener("dragleave", onWindowDragLeave);
    window.addEventListener("drop", onWindowDrop);
    window.addEventListener("paste", onPaste);

    return () => {
      window.removeEventListener("dragenter", onWindowDragEnter);
      window.removeEventListener("dragover", onWindowDragOver);
      window.removeEventListener("dragleave", onWindowDragLeave);
      window.removeEventListener("drop", onWindowDrop);
      window.removeEventListener("paste", onPaste);
      document.body.classList.remove("cerberus-dragging-files");
    };
  }, [processImageFile]);

  return (
    <div
      className="cerberus-chat"
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setIsDraggingOver(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setIsDraggingOver(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDraggingOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepthRef.current = 0;
        setIsDraggingOver(false);
        const file = e.dataTransfer.files?.[0] || e.dataTransfer.items?.[0]?.getAsFile();
        if (file) processImageFile(file);
      }}
    >
      <div className="cerberus-chat__toolbar">
        <div className="cerberus-chat__toolbar-left" />
        <div className="cerberus-chat__toolbar-right">
          <button
            type="button"
            className="cerberus-chat__toolbar-btn"
            onClick={handleClearChat}
            title="Limpar histórico da conversa atual"
          >
            <TrashIcon size={12} />
            <span>Limpar</span>
          </button>
        </div>
      </div>

      {isDraggingOver && (
        <div className="cerberus-chat__drop-overlay">
          <ImageIcon size={32} />
          <span>Solte a imagem para a Cerberus analisar</span>
        </div>
      )}

      <div className="cerberus-chat__messages-container" ref={scrollRef}>
        <div className="cerberus-chat__watermark" aria-hidden="true">Cerberus</div>
        {messages.map((msg) => (
          <CerberusAgentMessageItem
            key={msg.id}
            message={msg}
            isPlayingAudio={isPlayingAudio === msg.id}
            agentLanguage={agentConfig?.language}
            onTaskReplacement={(task) => setMessages((prev) =>
              prev.map((message) => message.id === msg.id ? { ...message, prepareTask: task } : message)
            )}
            onStopAudio={stopAudio}
            onPlayAudio={(txt, id) => void playNeuralSpeech(txt, id)}
          />
        ))}
        {isProcessing && <div className="cerberus-chat__thinking">Cerberus está analisando...</div>}
      </div>

      <div className="cerberus-chat__composer">
        <CerberusSlashCommandsMenu
          commands={matchingSlashCommands}
          selectedIndex={Math.min(slashSelectedIndex, Math.max(0, matchingSlashCommands.length - 1))}
          onSelect={handleSelectSlashCommand}
          onHoverIndex={setSlashSelectedIndex}
        />

        {isVoiceCallActive && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "6px 10px",
              marginBottom: 8,
              borderRadius: 8,
              background: "rgba(var(--color-accent-rgb, 22, 177, 149), 0.14)",
              border: "1px solid var(--color-accent, #16b195)",
              fontSize: 12,
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <UnmuteIcon size={13} />
              <span>
                {isRecording
                  ? "Ouvindo você... Fale seu comando ou dúvida"
                  : isProcessing
                    ? "Cerberus está pesquisando e pensando na resposta..."
                    : isPlayingAudio
                      ? "Cerberus está respondendo por voz..."
                      : "Conversa por voz ativa"}
              </span>
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              {isRecording && (
                <button
                  type="button"
                  className="cerberus-chat__toolbar-btn cerberus-chat__toolbar-btn--active"
                  onClick={() => stopVoiceRecording(false)}
                >
                  Enviar Fala
                </button>
              )}
              <button
                type="button"
                className="cerberus-chat__toolbar-btn"
                onClick={toggleVoiceCall}
              >
                Encerrar Voz
              </button>
            </div>
          </div>
        )}

        {attachedImage && (
          <div className="cerberus-chat__image-preview-bar">
            <img src={attachedImage} alt="Preview" className="cerberus-chat__preview-thumb" />
            <span style={{ fontSize: 12 }}>Print anexado</span>
            <button type="button" onClick={() => setAttachedImage(null)} className="cerberus-chat__preview-remove" title="Remover anexo">
              <XIcon size={14} />
            </button>
          </div>
        )}

        <div className="cerberus-chat__composer-box">
          <input
            ref={inputRef}
            type="text"
            className="cerberus-chat__composer-input"
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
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
                  setSlashSelectedIndex(
                    (prev) => (prev - 1 + matchingSlashCommands.length) % matchingSlashCommands.length
                  );
                  return;
                }
                if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
                  e.preventDefault();
                  const idx = Math.min(slashSelectedIndex, matchingSlashCommands.length - 1);
                  const chosen = matchingSlashCommands[idx];
                  if (chosen) {
                    handleSelectSlashCommand(chosen);
                    return;
                  }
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
            placeholder={
              isRecording
                ? "Ouvindo sua voz no microfone..."
                : "Digite '/' para comandos ou converse com a Cerberus..."
            }
            disabled={isProcessing || isRecording}
          />

          <div className="cerberus-chat__composer-actions">
            <button
              type="button"
              className={`cerberus-chat__mic-btn ${isRecording ? "cerberus-chat__mic-btn--active" : ""}`}
              onClick={() => (isRecording ? stopVoiceRecording(false) : void startVoiceRecording(true))}
              title={isRecording ? "Parar e enviar fala" : "Falar por voz com a Cerberus (envia automaticamente ao terminar de falar)"}
            >
              {isRecording ? <StopSquareSvg size={14} /> : <MicSvg size={16} />}
            </button>

            <button
              type="button"
              className={`cerberus-chat__send-btn ${inputValue.trim() || attachedImage ? "cerberus-chat__send-btn--active" : ""}`}
              onClick={isProcessing ? stopCurrentRequest : () => void handleSend()}
              disabled={!isProcessing && !inputValue.trim() && !attachedImage}
              title={isProcessing ? "Parar pedido" : "Enviar mensagem"}
              aria-label={isProcessing ? "Parar pedido" : "Enviar mensagem"}
            >
              {isProcessing ? <StopSquareSvg size={15} /> : <PaperAirplaneIcon size={15} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
