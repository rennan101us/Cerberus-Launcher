import { useState, useEffect, useCallback } from "react";
import type { CerberusAgentConfig, CerberusAgentMessage } from "@types";
import { useCerberusVoiceCall } from "@renderer/pages/chat-window/use-cerberus-voice-call";

const electron = (globalThis as any).electron;

/**
 * Controlador de voz em segundo plano da Cerberus (quando a janela de chat está fechada).
 * O antigo toast visual foi substituído pela janela flutuante nativa SoundwaveWindowService
 * (móvel e sempre no topo, inclusive sobre jogos em tela cheia).
 */
export function CerberusVoiceCallOverlay() {
  const [agentConfig, setAgentConfig] = useState<CerberusAgentConfig | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    electron.getAgentConfig?.().then((cfg: CerberusAgentConfig) => {
      if (cfg) setAgentConfig(cfg);
    }).catch(() => {});

    const cleanup = electron.onAgentConfigUpdated?.((cfg: CerberusAgentConfig) => {
      if (cfg) setAgentConfig(cfg);
    });
    return () => {
      cleanup?.();
    };
  }, []);

  const handleVoiceTurn = useCallback(
    async (
      audioBase64: string,
      browserTranscript: string | undefined,
      playSpeech: (text: string, id: string) => Promise<void>,
      startThinking: (hint?: string) => () => void,
      isActiveRef: React.MutableRefObject<boolean>
    ) => {
      setIsProcessing(true);
      const stopThinking = startThinking(browserTranscript || "");

      try {
        const isChatOpen = await electron.isChatWindowOpen?.().catch(() => false);
        const response: CerberusAgentMessage = await electron.sendAgentMessage({
          message: browserTranscript || "",
          channel: "soundwave",
          audioBase64,
          isVoice: true,
          captureScreenOnVisualIntent: true,
          chatWindowClosed: !isChatOpen,
        });

        stopThinking();
        setIsProcessing(false);

        if (!isActiveRef.current) {
          console.warn("[CerberusVoiceCallOverlay] Turn completed but voice call is no longer active, skipping speech.");
          return;
        }

        if (response.autoOpenPipVideoId) {
          void electron.openPipVideo?.(response.autoOpenPipVideoId, "Walkthrough Cerberus");
        }

        if (response.content) {
          await playSpeech(response.content, response.id);
        }
      } catch (err) {
        console.error("[CerberusVoiceCallOverlay] Error processing voice turn:", err);
        stopThinking();
        setIsProcessing(false);
      }
    },
    []
  );

  const voiceCall = useCerberusVoiceCall({
    agentConfig,
    isProcessingExternal: isProcessing,
    requireWakeWordInCall: false,
    onVoiceRecorded: async (audioBase64, browserTranscript) => {
      await handleVoiceTurn(
        audioBase64,
        browserTranscript,
        voiceCall.playNeuralSpeech,
        voiceCall.startThinkingFeedback,
        voiceCall.isVoiceCallActiveRef
      );
    },
  });

  useEffect(() => {
    const currentState = voiceCall.isPlayingAudio
      ? "speaking"
      : isProcessing
        ? "thinking"
        : (voiceCall.isRecording || voiceCall.isVoiceCallActive)
          ? "listening"
          : "idle";
    window.dispatchEvent(
      new CustomEvent("cerberus:agent-state-changed", { detail: currentState })
    );
  }, [isProcessing, voiceCall.isPlayingAudio, voiceCall.isRecording, voiceCall.isVoiceCallActive]);

  useEffect(() => {
    const unsubscribe = electron.onAgentWakeShortcut?.(async () => {
      if (voiceCall.isVoiceCallActiveRef.current) {
        voiceCall.toggleVoiceCall();
        return;
      }
      const isChatOpen = await electron.isChatWindowOpen?.().catch(() => false);
      if (!isChatOpen) voiceCall.toggleVoiceCall();
    });
    return () => {
      unsubscribe?.();
    };
  }, [voiceCall.isVoiceCallActiveRef, voiceCall.toggleVoiceCall]);

  useEffect(() => {
    const unsubscribeSpeak = electron.onAgentProactiveSpeech?.((payload: { text: string; id?: string }) => {
      if (payload?.text && voiceCall.isVoiceCallActiveRef.current && agentConfig?.voiceEnabled !== false) {
        voiceCall.enqueueProactiveSpeech(payload.text, payload.id || `proactive-${Date.now()}`);
      }
    });
    return () => {
      unsubscribeSpeak?.();
    };
  }, [agentConfig?.voiceEnabled, voiceCall.enqueueProactiveSpeech, voiceCall.isVoiceCallActiveRef]);

  // Nenhum toast fixo na janela principal; a janela flutuante SoundwaveWindowService exibe o estado em tempo real
  return null;
}
