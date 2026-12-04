import { extractCommandAfterCerberusWakeWord } from "./cerberus-wake-word.js";

export const CERBERUS_VOICE_SAMPLE_MS = 50;

export function hasCerberusVoiceSignal(consecutiveFrames: number): boolean {
  return consecutiveFrames >= 2;
}

export function resolveCerberusVoiceInput({
  transcript,
  finalTranscript,
  requireWakeWord,
  hasVoiceSignal,
  hasLevelDetector,
  hasSpeechRecognizer = false,
  isPushToTalk = false,
}: {
  transcript: string;
  finalTranscript: string;
  requireWakeWord: boolean;
  hasVoiceSignal: boolean;
  hasLevelDetector: boolean;
  hasSpeechRecognizer?: boolean;
  isPushToTalk?: boolean;
}): { text: string } | null {
  const candidate = (finalTranscript.trim() || transcript.trim());

  if (isPushToTalk) {
    if (candidate) {
      const wake = extractCommandAfterCerberusWakeWord(candidate);
      return { text: wake.matched ? wake.commandText : candidate };
    }
    return { text: "" };
  }

  if (candidate) {
    if (requireWakeWord) {
      const wake = extractCommandAfterCerberusWakeWord(candidate);
      if (!wake.matched) return null;
      return { text: wake.commandText };
    }
    const wake = extractCommandAfterCerberusWakeWord(candidate);
    return { text: wake.matched ? wake.commandText : candidate };
  }

  if (!hasVoiceSignal && hasLevelDetector) return null;

  if (!requireWakeWord) {
    return hasVoiceSignal || !hasSpeechRecognizer ? { text: "" } : null;
  }
  return null;
}
