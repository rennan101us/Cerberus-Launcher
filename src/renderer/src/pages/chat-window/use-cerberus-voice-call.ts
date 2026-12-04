import { useState, useRef, useCallback, useEffect } from "react";
import type { CerberusAgentConfig, CerberusSoundwaveMode } from "@types";
import { useCerberusSpeech } from "./use-cerberus-speech";
import { useCerberusVoiceCapture } from "./use-cerberus-voice-capture";

const SPEAKER_ECHO_MS = 250;

function getPlatformAccentColor(): string {
  return getComputedStyle(document.documentElement).getPropertyValue("--color-accent").trim() || "#16b195";
}

export interface UseCerberusVoiceCallOptions {
  agentConfig: CerberusAgentConfig | null;
  isProcessingExternal?: boolean;
  requireWakeWordInCall?: boolean;
  onVoiceRecorded: (audioBase64: string, browserTranscript?: string) => Promise<void>;
}

export function useCerberusVoiceCall({
  agentConfig, isProcessingExternal = false, requireWakeWordInCall = false, onVoiceRecorded,
}: UseCerberusVoiceCallOptions) {
  const [isVoiceCallActive, setIsVoiceCallActive] = useState(false);
  const isVoiceCallActiveRef = useRef(false);
  const turnPending = useRef(false);
  const processing = useRef(isProcessingExternal);
  processing.current = isProcessingExternal;
  const echoTimer = useRef<number | undefined>(undefined);
  const echoUntil = useRef(0);
  const pendingUpdates = useRef(new Map<string, string>());
  const lastSoundwavePush = useRef(0);
  const disposed = useRef(false);
  const reconcile = useRef<() => void>(() => undefined);
  const stopCapture = useRef<(abort: boolean) => void>(() => undefined);

  const emitSoundwave = useCallback((mode: CerberusSoundwaveMode, level = 0, throttleMs = 0) => {
    const now = Date.now();
    if (now - lastSoundwavePush.current < throttleMs) return;
    lastSoundwavePush.current = now;
    const accentColor = getPlatformAccentColor();
    void window.electron.updateSoundwaveState?.({ mode, accentColor, level });
    window.dispatchEvent(
      new CustomEvent("cerberus:soundwave-update", {
        detail: { mode, accentColor, level },
      })
    );
  }, []);

  const clearEchoTimer = useCallback(() => {
    if (echoTimer.current !== undefined) window.clearTimeout(echoTimer.current);
    echoTimer.current = undefined;
  }, []);

  const speech = useCerberusSpeech({
    agentConfig,
    beforeSpeech: () => {
      stopCapture.current(true);
      emitSoundwave("speaking", 0.85);
    },
    onIdle: () => {
      if (disposed.current) return;
      echoUntil.current = Date.now() + SPEAKER_ECHO_MS;
      clearEchoTimer();
      echoTimer.current = window.setTimeout(() => reconcile.current(), SPEAKER_ECHO_MS);
    },
  });

  const capture = useCerberusVoiceCapture({
    language: agentConfig?.language ?? "pt-BR",
    microphoneDeviceId: agentConfig?.microphoneDeviceId,
    microphoneSensitivity: agentConfig?.microphoneSensitivity,
    emitSoundwave,
    onSpeech: async (audio, text) => {
      if (disposed.current || turnPending.current || speech.isSpeechBusy()) return;
      turnPending.current = true;
      try {
        await onVoiceRecorded(audio, text);
      } catch {
        // Failed requests still release the microphone for the next turn.
      } finally {
        turnPending.current = false;
        reconcile.current();
      }
    },
    onIgnored: () => reconcile.current(),
    onError: () => {
      isVoiceCallActiveRef.current = false;
      setIsVoiceCallActive(false);
      emitSoundwave("hidden");
    },
  });
  stopCapture.current = capture.stop;
  const { start: startCapture, stop: stopVoiceRecording, hasSpeech } = capture;
  const { isSpeechBusy, playNeuralSpeech, stopAudio: stopSpeech } = speech;
  const startVoiceRecording = useCallback(async (enableVad = false) => {
    if (disposed.current || turnPending.current || processing.current ||
        isSpeechBusy() || Date.now() < echoUntil.current) return;
    const continuous = isVoiceCallActiveRef.current;
    await startCapture(enableVad || continuous, continuous, continuous && requireWakeWordInCall);
  }, [isSpeechBusy, requireWakeWordInCall, startCapture]);

  reconcile.current = () => {
    if (disposed.current || turnPending.current || processing.current ||
        isSpeechBusy() || Date.now() < echoUntil.current) return;
    if (pendingUpdates.current.size && !hasSpeech()) {
      const next = pendingUpdates.current.entries().next().value;
      if (next) {
        const [id, text] = next;
        pendingUpdates.current.delete(id);
        void playNeuralSpeech(text, id);
        return;
      }
    }
    if (isVoiceCallActiveRef.current) void startVoiceRecording(true);
  };

  const enqueueProactiveSpeech = useCallback((text: string, id: string) => {
    if (!text.trim() || disposed.current) return;
    pendingUpdates.current.set(id, text);
    if (pendingUpdates.current.size > 6) {
      const oldest = pendingUpdates.current.keys().next().value;
      if (oldest) pendingUpdates.current.delete(oldest);
    }
    reconcile.current();
  }, []);

  const stopAudio = useCallback(() => {
    pendingUpdates.current.clear();
    stopSpeech();
  }, [stopSpeech]);

  const startThinkingFeedback = useCallback((_transcriptHint?: string) => {
    emitSoundwave("thinking", 0.5);
    return () => undefined;
  }, [emitSoundwave]);

  const stopVoiceCall = useCallback(() => {
    isVoiceCallActiveRef.current = false;
    setIsVoiceCallActive(false);
    stopVoiceRecording(true);
    stopAudio();
    clearEchoTimer();
    echoUntil.current = 0;
    emitSoundwave("hidden");
  }, [clearEchoTimer, emitSoundwave, stopAudio, stopVoiceRecording]);

  const startVoiceCall = useCallback(() => {
    if (isVoiceCallActiveRef.current) return;
    isVoiceCallActiveRef.current = true;
    setIsVoiceCallActive(true);
    reconcile.current();
  }, []);

  const toggleVoiceCall = useCallback(() => {
    if (isVoiceCallActiveRef.current) stopVoiceCall();
    else startVoiceCall();
  }, [startVoiceCall, stopVoiceCall]);

  useEffect(() => {
    if (!isProcessingExternal) reconcile.current();
  }, [isProcessingExternal]);

  useEffect(() => {
    const inBigPicture = Boolean(document.getElementById("big-picture"));
    if (speech.isPlayingAudio) emitSoundwave("speaking", 0.85);
    else if (isProcessingExternal) emitSoundwave("thinking", 0.5);
    else if (capture.isRecording || isVoiceCallActive) emitSoundwave("listening", 0.12);
    else if (!inBigPicture) emitSoundwave("hidden");
  }, [capture.isRecording, emitSoundwave, isProcessingExternal, isVoiceCallActive, speech.isPlayingAudio]);

  useEffect(() => window.electron.onAgentSoundwaveClosed?.(() => {
    if (isVoiceCallActiveRef.current || capture.isRecording) stopVoiceCall();
  }), [capture.isRecording, stopVoiceCall]);

  useEffect(() => {
    disposed.current = false;
    return () => {
      disposed.current = true;
      isVoiceCallActiveRef.current = false;
      stopVoiceRecording(true);
      stopAudio();
      clearEchoTimer();
      emitSoundwave("hidden");
    };
  }, [clearEchoTimer, emitSoundwave, stopAudio, stopVoiceRecording]);

  return {
    isRecording: capture.isRecording,
    isPlayingAudio: speech.isPlayingAudio,
    isVoiceCallActive, isVoiceCallActiveRef, stopAudio, playNeuralSpeech, enqueueProactiveSpeech,
    startThinkingFeedback, startVoiceRecording, stopVoiceRecording, toggleVoiceCall, startVoiceCall,
  };
}
