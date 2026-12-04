import { ENGLISH_PHONETIC_MAP } from "./phonetic-dictionary.js";

/**
 * Bilingual speech formatting and phonetic normalization for Cerberus Voice (Vivienne Multilingual).
 * Prepares clean conversational text and adapts English words/game titles so Vivienne pronounces
 * English terms naturally within Portuguese sentences.
 */
export class BilingualSpeechFormatter {
  public static readonly ENGLISH_PHONETIC_MAP = ENGLISH_PHONETIC_MAP;

  /**
   * Limpa formatação Markdown, links, rodapés de fontes, tabelas, blocos de código e emojis,
   * e aplica adaptação fonética de palavras em inglês quando em contexto português.
   */
  public static cleanForSpeech(text: string, language: "pt-BR" | "en-GB" = "pt-BR"): string {
    if (!text) return "";

    let cleaned = text
      .replace(/🔍\s*\*?Fontes no Google:\*?[\s\S]*$/i, "")
      .replace(/```[\s\S]*?```/g, "")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/https?:\/\/\S+/gi, "")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/^>\s+/gm, "")
      .replace(/^\s*[-*+]\s+/gm, "")
      .replace(/^\s*\d+\.\s+/gm, "")
      .replace(/^\s*[-*_]{3,}\s*$/gm, "")
      .replace(/[*_~]{1,3}(.*?)[*_~]{1,3}/g, "$1")
      .replace(/\p{Extended_Pictographic}\uFE0F?|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
      .replace(/(?:^|\s)(?:[:;=8]['-]?[)D(\\/pP3*|]+|<3|\\[oO]\/|>_<|[xX][dD]|-_-)(?=\s|$)/g, "")
      .replace(/\r\n/g, "\n")
      .replace(/\n+/g, ". ")
      .replace(/\.\s*\./g, ".")
      .replace(/\s{2,}/g, " ")
      .trim();

    if (language === "pt-BR") {
      for (const [pattern, replacement] of this.ENGLISH_PHONETIC_MAP) {
        cleaned = cleaned.replace(pattern, replacement);
      }
    }

    return cleaned;
  }

  /**
   * Constrói payload SSML compatível com o endpoint Edge ReadAloud para a Cerberus Voice (Vivienne).
   */
  public static formatBilingualSsml(
    text: string,
    voiceName: string,
    language: "pt-BR" | "en-GB" = "pt-BR",
    pitchStr = "+5Hz",
    rateStr = "+5%"
  ): string {
    const cleanText = this.cleanForSpeech(text, language);
    if (!cleanText) return "";

    const xmlLang = language === "en-GB" ? "en-US" : "pt-BR";
    const escaped = this.escapeXml(cleanText);

    return (
      `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${xmlLang}">` +
      `<voice name="${voiceName}">` +
      `<prosody pitch="${pitchStr}" rate="${rateStr}">` +
      `${escaped}` +
      `</prosody></voice></speak>`
    );
  }

  public static splitIntoSentences(text: string, language: "pt-BR" | "en-GB" = "pt-BR"): string[] {
    const clean = this.cleanForSpeech(text, language);
    if (!clean) return [];

    const rawSentences = clean.split(/(?<=[.!?])\s+/);
    const result: string[] = [];

    for (const s of rawSentences) {
      const trimmed = s.trim();
      if (trimmed.length > 0) {
        result.push(trimmed);
      }
    }
    return result;
  }

  public static splitIntoChunks(text: string, maxChars = 1600, language: "pt-BR" | "en-GB" = "pt-BR"): string[] {
    const sentences = this.splitIntoSentences(text, language);
    if (sentences.length === 0) return [];

    const chunks: string[] = [];
    let current = "";

    for (const sentence of sentences) {
      if (!current) {
        current = sentence;
      } else if (current.length + 1 + sentence.length <= maxChars) {
        current += ` ${sentence}`;
      } else {
        chunks.push(current);
        current = sentence;
      }
    }

    if (current) {
      chunks.push(current);
    }

    return chunks;
  }

  private static escapeXml(unsafe: string): string {
    return unsafe
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }
}
