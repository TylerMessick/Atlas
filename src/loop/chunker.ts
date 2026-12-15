export interface SentenceChunker {
  push(delta: string): void;
  flush(): void;
}

// A sentence ends at . ! or ? (plus any closing quote or bracket) followed by
// whitespace. Requiring the whitespace keeps "3.5" in one piece.
const SENTENCE_END = /[.!?]["')\]]*\s+/g;

function cutPoint(text: string, maxChars: number): number {
  const head = text.slice(0, maxChars);
  const comma = head.lastIndexOf(',');
  if (comma > maxChars / 2) return comma + 1;
  const space = head.lastIndexOf(' ');
  return space > 0 ? space : maxChars;
}

/**
 * Turns streamed text into pieces the voice can speak one at a time.
 * Short sentences are merged until minChars so the voice is not asked for
 * two-word clips; nothing longer than maxChars is ever emitted.
 */
export function createSentenceChunker(
  onSentence: (sentence: string) => void,
  opts: { minChars?: number; maxChars?: number } = {},
): SentenceChunker {
  const minChars = opts.minChars ?? 24;
  const maxChars = opts.maxChars ?? 280;
  let buffer = '';

  function emit(text: string) {
    let rest = text.trim();
    while (rest.length > maxChars) {
      const cut = cutPoint(rest, maxChars);
      onSentence(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) onSentence(rest);
  }

  function nextCut(): number {
    SENTENCE_END.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = SENTENCE_END.exec(buffer))) {
      const end = match.index + match[0].length;
      if (buffer.slice(0, end).trim().length >= minChars) return end;
    }
    return -1;
  }

  return {
    push(delta) {
      buffer += delta;
      for (let cut = nextCut(); cut !== -1; cut = nextCut()) {
        emit(buffer.slice(0, cut));
        buffer = buffer.slice(cut);
      }
      // A run-on with no sentence end still has to reach the voice.
      while (buffer.length > maxChars * 2) {
        const cut = cutPoint(buffer, maxChars);
        emit(buffer.slice(0, cut));
        buffer = buffer.slice(cut);
      }
    },
    flush() {
      const rest = buffer;
      buffer = '';
      emit(rest);
    },
  };
}
