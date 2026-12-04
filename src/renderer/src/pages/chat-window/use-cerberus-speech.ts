import { useCallback, useRef, useState } from "react";
import type { CerberusAgentConfig } from "@types";
import { createCerberusSpeechQueue, splitCerberusSpeech } from "./cerberus-speech-queue";

let sharedAudioContext: AudioContext | null = null;
function getSharedAudioContext(): AudioContext {
  if (!sharedAudioContext || sharedAudioContext.state === "closed") {
    sharedAudioContext = new AudioContext();
  }
  return sharedAudioContext;
}

function playClip(dataUrl: string, signal: AbortSignal, volumeMultiplier = 1.0): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const audio = new Audio(dataUrl);
    let cleanupGain: (() => void) | undefined;
    if (volumeMultiplier > 1.0 && typeof AudioContext !== "undefined") {
      try {
        const ctx = getSharedAudioContext();
        if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
        const source = ctx.createMediaElementSource(audio);
        const gain = ctx.createGain();
        gain.gain.value = volumeMultiplier;
        source.connect(gain);
        gain.connect(ctx.destination);
        cleanupGain = () => {
          try {
            source.disconnect();
            gain.disconnect();
          } catch {}
        };
      } catch {}
    } else {
      audio.volume = Math.min(1, Math.max(0, volumeMultiplier));
    }

    const finish = (played: boolean) => {
      audio.onended = null;
      audio.onerror = null;
      signal.removeEventListener("abort", abort);
      cleanupGain?.();
      resolve(played);
    };
    const abort = () => {
      audio.pause();
      finish(false);
    };
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    signal.addEventListener("abort", abort, { once: true });
    void audio.play().catch(() => finish(false));
  });
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve();
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function useCerberusSpeech({
  agentConfig, beforeSpeech, onIdle,
}: {
  agentConfig: CerberusAgentConfig | null;
  beforeSpeech: () => void;
  onIdle: () => void;
}) {
  const [isPlayingAudio, setIsPlayingAudio] = useState<string | null>(null);
  const handlers = useRef({ beforeSpeech, onIdle });
  handlers.current = { beforeSpeech, onIdle };
  const queueRef = useRef<ReturnType<typeof createCerberusSpeechQueue> | null>(null);
  if (!queueRef.current) {
    queueRef.current = createCerberusSpeechQueue(() => {
      setIsPlayingAudio(null);
      handlers.current.onIdle();
    });
  }

  const playNeuralSpeech = useCallback(async (text: string, id: string) => {
    if (!text.trim()) return;
    const queue = queueRef.current;
    if (!queue) return;
    if (!queue.busy) {
      handlers.current.beforeSpeech();
      setIsPlayingAudio(id);
    }
    await queue.enqueue(async (signal) => {
      setIsPlayingAudio(id);
      const language = agentConfig?.language ?? "pt-BR";
      const cleanText = text
        .replace(/\p{Extended_Pictographic}\uFE0F?|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
        .replace(/(?:^|\s)(?:[:;=8]['-]?[)D(\\/pP3*|]+|<3|\\[oO]\/|>_<|[xX][dD]|-_-)(?=\s|$)/g, "")
        .trim();
      const pieces = splitCerberusSpeech(cleanText || text, language);
      const volumeBoost = Math.max(0.5, Math.min(2.0, agentConfig?.voiceVolumeBoost ?? 1.25));
      const synthesize = async (piece: string): Promise<string> => {
        const maxAttempts = 3;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          if (signal.aborted) return "";
          const audio = await window.electron.synthesizeSpeech(piece, {
            language,
            persona: agentConfig?.voicePersona ?? "vivienne_bright",
            engine: agentConfig?.ttsEngine ?? "edge",
            pitch: agentConfig?.voicePitch,
            rate: agentConfig?.voiceRate,
          }).catch(() => "");
          if (audio) return audio;
          if (attempt < maxAttempts) {
            await sleepWithAbort(250 * attempt, signal);
          }
        }
        return "";
      };

      let pendingAudio = pieces.length ? synthesize(pieces[0]) : Promise.resolve("");
      for (const [index] of pieces.entries()) {
        const audio = await pendingAudio;
        if (signal.aborted) return;
        pendingAudio = pieces[index + 1] ? synthesize(pieces[index + 1]) : Promise.resolve("");
        if (audio) {
          const played = await playClip(audio, signal, volumeBoost);
          if (!played && !signal.aborted) {
            // Retry playback once with standard volume if gain node path failed
            await playClip(audio, signal, Math.min(1, volumeBoost));
          }
        }
        if (signal.aborted) return;
      }
    });
  }, [agentConfig]);

  const stopAudio = useCallback(() => queueRef.current?.stop(), []);
  const isSpeechBusy = useCallback(() => queueRef.current?.busy === true, []);
  return { isPlayingAudio, isSpeechBusy, playNeuralSpeech, stopAudio };
}
