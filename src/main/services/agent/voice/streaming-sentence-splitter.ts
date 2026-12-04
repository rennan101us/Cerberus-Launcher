/**
 * Divisor incremental de sentenças para Streaming LLM -> Streaming TTS:
 * emite frases completas assim que encontra pontuação terminativa (`.`, `!`, `?`),
 * reduzindo a latência do primeiro áudio na Soundwave e nos Chats.
 */
export class StreamingSentenceSplitter {
  private buffer = "";
  private readonly minSentenceLen: number;

  constructor(minSentenceLen = 18) {
    this.minSentenceLen = minSentenceLen;
  }

  public push(chunk: string): string[] {
    if (!chunk) return [];
    this.buffer += chunk;
    const ready: string[] = [];

    // Ignora blocos de código cerberus-code durante streaming vocal
    const stripped = this.buffer.replace(/```cerberus-code[\s\S]*?```/gi, "");
    if (stripped.includes("```cerberus-code")) {
      return [];
    }

    let match: RegExpExecArray | null;
    const boundary = /([^.!?\n]+[.!?]+)(?:\s+|$)/;
    while ((match = boundary.exec(this.buffer)) !== null) {
      const candidate = match[1].trim();
      if (candidate.length < this.minSentenceLen) {
        // Frase muito curta (ex.: "Dr." ou "1.") — aguarda mais texto
        break;
      }
      ready.push(candidate);
      this.buffer = this.buffer.slice(match.index + match[0].length);
    }

    return ready;
  }

  public flush(): string[] {
    const clean = this.buffer
      .replace(/```cerberus-code[\s\S]*?```/gi, "")
      .trim();
    this.buffer = "";
    return clean ? [clean] : [];
  }
}
