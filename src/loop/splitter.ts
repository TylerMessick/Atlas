const OPEN = '<visual>';
const CLOSE = '</visual>';

export interface ReplySplitter {
  push(delta: string): void;
  flush(): void;
}

/**
 * Separates a streamed reply into the words to speak and the one graphic the
 * brain may add at the end as <visual>{json}</visual>. Speech is passed on at
 * once; only a tail that could still turn out to be the tag is held back.
 */
export function createReplySplitter(onText: (text: string) => void, onVisual: (json: string) => void): ReplySplitter {
  let mode: 'speech' | 'visual' | 'done' = 'speech';
  let held = '';

  return {
    push(delta) {
      if (mode === 'done') return;
      held += delta;
      if (mode === 'speech') {
        const at = held.indexOf(OPEN);
        if (at === -1) {
          let keep = 0;
          for (let n = Math.min(OPEN.length - 1, held.length); n > 0; n -= 1) {
            if (OPEN.startsWith(held.slice(-n))) {
              keep = n;
              break;
            }
          }
          const out = held.slice(0, held.length - keep);
          if (out) onText(out);
          held = held.slice(held.length - keep);
          return;
        }
        if (at > 0) onText(held.slice(0, at));
        held = held.slice(at + OPEN.length);
        mode = 'visual';
      }
      const end = held.indexOf(CLOSE);
      if (end !== -1) {
        mode = 'done';
        const json = held.slice(0, end).trim();
        held = '';
        if (json) onVisual(json);
      }
    },
    flush() {
      // A held tail that never became the tag was speech; a graphic that never closed is dropped.
      if (mode === 'speech' && held) onText(held);
      held = '';
      mode = 'done';
    },
  };
}
