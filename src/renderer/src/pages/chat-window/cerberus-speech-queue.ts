export function splitCerberusSpeech(text: string, language: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  const pieces: string[] = [];
  const limit = 320;
  const segmenter = new Intl.Segmenter(language, { granularity: "sentence" });
  const sentences = Array.from(segmenter.segment(trimmed), (s) => s.segment.trim()).filter(Boolean);

  let buffer = "";

  for (const sentence of sentences) {
    // If a single sentence is exceptionally long, split only by clause punctuation (, ; : —)
    if (sentence.length > 200) {
      if (buffer.trim()) {
        pieces.push(buffer.trim());
        buffer = "";
      }
      const clauses = sentence.split(/(?<=[,;:—])\s+/);
      let clauseBuffer = "";
      for (const clause of clauses) {
        if (clauseBuffer && clauseBuffer.length + clause.length + 1 > limit) {
          pieces.push(clauseBuffer.trim());
          clauseBuffer = clause;
        } else {
          clauseBuffer = clauseBuffer ? `${clauseBuffer} ${clause}` : clause;
        }
      }
      if (clauseBuffer.trim()) {
        buffer = clauseBuffer.trim();
      }
      continue;
    }

    if (buffer && buffer.length + sentence.length + 1 > limit) {
      pieces.push(buffer.trim());
      buffer = sentence;
    } else {
      buffer = buffer ? `${buffer} ${sentence}` : sentence;
    }
  }

  if (buffer.trim()) {
    pieces.push(buffer.trim());
  }

  return pieces;
}

export function createCerberusSpeechQueue(onIdle: () => void) {
  let tail = Promise.resolve();
  let generation = new AbortController();
  let pending = 0;
  return {
    get busy() { return pending > 0; },
    enqueue(play: (signal: AbortSignal) => Promise<void>): Promise<void> {
      const signal = generation.signal;
      pending++;
      const next = tail.then(async () => {
        if (!signal.aborted) await play(signal);
      }).catch(() => undefined).finally(() => {
        if (signal.aborted) return;
        pending--;
        if (pending === 0) onIdle();
      });
      tail = next;
      return next;
    },
    stop() {
      generation.abort();
      generation = new AbortController();
      const wasBusy = pending > 0;
      pending = 0;
      tail = Promise.resolve();
      if (wasBusy) onIdle();
    },
  };
}
