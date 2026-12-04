import { useCallback, useRef, useState } from "react";
import type { CerberusLanguage, CerberusSoundwaveMode } from "@types";
import {
  CERBERUS_VOICE_SAMPLE_MS,
  hasCerberusVoiceSignal,
  resolveCerberusVoiceInput,
} from "../../../../shared/cerberus-voice-input";

type RecognitionResult = { 0: { transcript: string }; isFinal: boolean };
interface SpeechRecognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface VoiceCapture {
  recorder?: MediaRecorder;
  recognizer?: SpeechRecognizer;
  stream?: MediaStream;
  aborted: boolean;
  hasSignal: boolean;
  suspended: boolean;
  cleanupDetector?: () => void;
}

const readCapture = (blob: Blob) => new Promise<string>((resolve) => {
  const reader = new FileReader();
  reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : "");
  reader.readAsDataURL(blob);
});

export function useCerberusVoiceCapture({
  language,
  microphoneDeviceId,
  microphoneSensitivity,
  emitSoundwave,
  onSpeech,
  onIgnored,
  onError,
}: {
  language: CerberusLanguage;
  microphoneDeviceId?: string;
  microphoneSensitivity?: number;
  emitSoundwave: (mode: CerberusSoundwaveMode, level?: number, throttleMs?: number) => void;
  onSpeech: (audio: string, text?: string) => Promise<void>;
  onIgnored: () => void;
  onError: () => void;
}) {
  const [isRecording, setIsRecording] = useState(false);
  const captureRef = useRef<VoiceCapture | null>(null);
  const handlersRef = useRef({ onSpeech, onIgnored, onError });
  handlersRef.current = { onSpeech, onIgnored, onError };

  const stop = useCallback((abort = false) => {
    const capture = captureRef.current;
    if (!capture) return;
    if (abort) capture.aborted = true;
    // Do not release a pending permission request until it settles.
    if (capture.suspended) return;
    capture.suspended = true;
    capture.cleanupDetector?.();
    capture.cleanupDetector = undefined;
    try {
      if (abort) capture.recognizer?.abort();
      else capture.recognizer?.stop();
    } catch {}
    if (capture.recorder?.state === "recording") capture.recorder.stop();
    capture.stream?.getTracks().forEach((track) => track.stop());
    setIsRecording(false);
  }, []);

  const start = useCallback(async (useVad: boolean, continuous: boolean, requireWakeWord: boolean) => {
    if (captureRef.current) return;
    const capture: VoiceCapture = { aborted: false, hasSignal: false, suspended: false };
    captureRef.current = capture;
    try {
      await window.electron.ensureMicPermission?.().catch(() => undefined);
      if (capture.aborted) {
        captureRef.current = null;
        handlersRef.current.onIgnored();
        return;
      }
      const audioConstraints: MediaTrackConstraints = {
        deviceId: microphoneDeviceId ? { ideal: microphoneDeviceId } : undefined,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      };
      Object.assign(audioConstraints, {
        googEchoCancellation: true,
        googExperimentalEchoCancellation: true,
        googAutoGainControl: true,
        googNoiseSuppression: true,
        googHighpassFilter: true,
      });
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
      });
      capture.stream = stream;
      if (capture.aborted) {
        stream.getTracks().forEach((track) => track.stop());
        captureRef.current = null;
        handlersRef.current.onIgnored();
        return;
      }

      const recorder = new MediaRecorder(stream, MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? { mimeType: "audio/webm;codecs=opus" }
        : undefined);
      capture.recorder = recorder;
      const chunks: Blob[] = [];
      let transcript = "";
      let finalTranscript = "";
      let lastVoice = Date.now();
      let hasLevelDetector = false;
      let hasSpeechRecognizer = false;
      let finishRecognition: (() => void) | undefined;
      const recognitionDone = new Promise<void>((resolve) => { finishRecognition = resolve; });
      try {
        const browser = window as Window & {
          SpeechRecognition?: new () => SpeechRecognizer;
          webkitSpeechRecognition?: new () => SpeechRecognizer;
        };
        const SpeechRecognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
        if (SpeechRecognition) {
          const recognition = new SpeechRecognition();
          recognition.lang = language;
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.onend = () => finishRecognition?.();
          recognition.onerror = () => {
            hasSpeechRecognizer = false;
          };
          recognition.onresult = ({ results }) => {
            if (capture.aborted) return;
            const segments = Array.from(results);
            transcript = segments.map((segment) => segment[0].transcript.trim()).join(" ").trim();
            finalTranscript = segments.filter((segment) => segment.isFinal)
              .map((segment) => segment[0].transcript.trim()).join(" ").trim();
            if (transcript) {
              hasSpeechRecognizer = true;
              capture.hasSignal = true;
              lastVoice = Date.now();
            }
          };
          recognition.start();
          hasSpeechRecognizer = true;
          capture.recognizer = recognition;
        }
      } catch {}

      recorder.ondataavailable = ({ data }) => {
        if (data.size && !capture.aborted) chunks.push(data);
      };
      recorder.onstop = async () => {
        capture.cleanupDetector?.();
        stream.getTracks().forEach((track) => track.stop());
        setIsRecording(false);
        if (capture.recognizer && !capture.aborted && !finalTranscript) {
          let timer: number | undefined;
          await Promise.race([
            recognitionDone,
            new Promise<void>((resolve) => { timer = window.setTimeout(resolve, 325); }),
          ]);
          if (timer !== undefined) window.clearTimeout(timer);
        }
        if (capture.recognizer) {
          capture.recognizer.onresult = null;
          capture.recognizer.onend = null;
          capture.recognizer.onerror = null;
        }
        const effectiveHasSpeechRecognizer =
          hasSpeechRecognizer && Boolean(finalTranscript.trim() || transcript.trim());
        const input = resolveCerberusVoiceInput({
          transcript,
          finalTranscript,
          requireWakeWord,
          hasVoiceSignal: capture.hasSignal,
          hasLevelDetector,
          hasSpeechRecognizer: effectiveHasSpeechRecognizer,
          isPushToTalk: !continuous,
        });
        const audio = input && chunks.length && !capture.aborted
          ? await readCapture(new Blob(chunks, { type: recorder.mimeType })) : "";
        captureRef.current = null;
        if (!input || !audio || capture.aborted) {
          handlersRef.current.onIgnored();
          return;
        }
        await handlersRef.current.onSpeech(audio, input.text || undefined);
      };

      try {
        const context = new AudioContext();
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        context.createMediaStreamSource(stream).connect(analyser);
        const samples = new Uint8Array(analyser.fftSize);
        let consecutiveFrames = 0;
        let ambientNoiseFloor = 0.01;
        const baseThreshold = Math.max(0.008, microphoneSensitivity ?? 0.015);
        const startedAt = Date.now();
        const interval = window.setInterval(() => {
          if (context.state !== "running" || recorder.state !== "recording") return;
          hasLevelDetector = true;
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
          const rms = Math.sqrt(sum / samples.length);
          emitSoundwave("listening", Math.min(1, rms * 14), 65);
          const now = Date.now();

          // Dynamic ambient noise floor tracking (adapts to background game music/sound)
          if (!capture.hasSignal || rms < ambientNoiseFloor * 1.5) {
            ambientNoiseFloor = ambientNoiseFloor * 0.94 + rms * 0.06;
          }

          const dynamicThreshold = Math.max(baseThreshold, ambientNoiseFloor * 1.7 + 0.01);

          if (rms > dynamicThreshold) {
            consecutiveFrames++;
            if (hasCerberusVoiceSignal(consecutiveFrames)) capture.hasSignal = true;
            if (capture.hasSignal) lastVoice = now;
          } else {
            consecutiveFrames = 0;
          }
          if (useVad && capture.hasSignal && now - lastVoice > 1500) stop();
          else if (!continuous && !capture.hasSignal && now - startedAt > 15000) stop(true);
          else if (continuous && now - startedAt > 30_000) stop(!capture.hasSignal);
        }, CERBERUS_VOICE_SAMPLE_MS);
        capture.cleanupDetector = () => {
          window.clearInterval(interval);
          void context.close().catch(() => undefined);
        };
        void context.resume().catch(() => undefined);
      } catch {}
      recorder.start(200);
      setIsRecording(true);
      emitSoundwave("listening", 0.12);
    } catch {
      capture.cleanupDetector?.();
      capture.stream?.getTracks().forEach((track) => track.stop());
      try { capture.recognizer?.abort(); } catch {}
      captureRef.current = null;
      setIsRecording(false);
      if (!capture.aborted) handlersRef.current.onError();
      else handlersRef.current.onIgnored();
    }
  }, [emitSoundwave, language, microphoneDeviceId, microphoneSensitivity, stop]);

  return {
    start, stop, isRecording,
    hasSpeech: useCallback(() => Boolean(captureRef.current?.hasSignal), []),
  };
}
