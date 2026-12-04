/**
 * Reconhecimento multi-pronúncia da Wake Word "Cerberus" para microfone aberto e Push-to-Talk.
 * Suporta todas as variações fonéticas transcritas por motores STT em pt-BR e en-GB:
 * - cerberus, cérberus, cerberos, cérberos
 * - kerberos, kérberos, kerberus, kérberus
 * - serberus, sérberus, serberos, sérberos
 * - cerbero, cérbero, kerbero, kérbero, serbero, sérbero
 * - querberus, quérberus, querberos, quérberos
 * - cérebros, cerebros, cérebro, cerebro (autocorreção comum do WebSpeech pt-BR)
 * - severus, séverus, serverus
 */

const WAKE_WORD_REGEX =
  /\b(?:c[eé]rber[uo]s?|k[eé]rber[uo]s?|s[eé]rber[uo]s?|qu[eé]rber[uo]s?|c[eé]rebros?|s[eé]verus|serverus)\b/i;

export interface WakeWordMatchResult {
  matched: boolean;
  wakeWord: string;
  commandText: string;
  hasCommand?: boolean;
}

export function extractCommandAfterCerberusWakeWord(rawTranscript: string): WakeWordMatchResult {
  const text = (rawTranscript || "").trim();
  if (!text) {
    return { matched: false, wakeWord: "", commandText: "" };
  }

  const match = WAKE_WORD_REGEX.exec(text);
  if (!match || match.index === undefined) {
    return { matched: false, wakeWord: "", commandText: "" };
  }

  const wakeWord = match[0];
  const afterWake = text
    .slice(match.index + wakeWord.length)
    .replace(/^[\s,!?.:;—-]+/, "")
    .trim();

  // Se o usuário disse apenas "Cerberus" / "Oi Cerberus", preserva a saudação para ela responder
  const commandText = afterWake.length > 0 ? afterWake : `Oi Cerberus`;

  return {
    matched: true,
    wakeWord,
    commandText,
    hasCommand: /[\p{L}\p{N}]/u.test(afterWake),
  };
}
