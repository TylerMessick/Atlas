const TAGS = ['visual', 'log', 'music', 'remember', 'forget'] as const;
/** The blocks the brain may add after its spoken words: a graphic, something to log, music to play, a thing to remember or forget. */
export type BlockTag = (typeof TAGS)[number];
const OPENS = TAGS.map((tag) => `<${tag}>`);
const LONGEST_OPEN = Math.max(...OPENS.map((open) => open.length));

export interface ReplySplitter {
  push(delta: string): void;
  flush(): void;
}

/**
 * Separates a streamed reply into the words to speak and the blocks the brain
 * adds, such as <visual>{json}</visual>. Speech is passed on at once; only a
 * tail that could still turn out to be a tag is held back. The brain is asked
 * to put its words first, but an answer is never dropped for coming after a
 * block: words there are spoken too. Only the blank space and code-fence marks
 * that models leave around a block are left out.
 */
export function createReplySplitter(onText: (text: string) => void, onBlock: (tag: BlockTag, body: string) => void): ReplySplitter {
  let mode: 'speech' | 'block' | 'tail' = 'speech';
  let tag: BlockTag = 'visual';
  let held = '';
  let finished = false;

  /** Handles what is held so far; true means something was consumed and there may be more to do. */
  function step(): boolean {
    if (mode === 'tail') {
      // Just past a block: skip what is only padding, and treat the first real character as speech again.
      held = held.replace(/^[\s`]+/, '');
      if (!held) return false;
      mode = 'speech';
    }
    if (mode === 'block') {
      const close = `</${tag}>`;
      const end = held.indexOf(close);
      if (end === -1) return false;
      const body = held.slice(0, end).trim();
      held = held.slice(end + close.length);
      mode = 'tail';
      if (body) onBlock(tag, body);
      return true;
    }

    let at = -1;
    let found: BlockTag | null = null;
    for (const candidate of TAGS) {
      const index = held.indexOf(`<${candidate}>`);
      if (index !== -1 && (at === -1 || index < at)) {
        at = index;
        found = candidate;
      }
    }
    if (found) {
      if (mode === 'speech' && at > 0) onText(held.slice(0, at));
      held = held.slice(at + found.length + 2);
      tag = found;
      mode = 'block';
      return true;
    }

    let keep = 0;
    for (let n = Math.min(LONGEST_OPEN - 1, held.length); n > 0; n -= 1) {
      const tail = held.slice(-n);
      if (OPENS.some((open) => open.startsWith(tail))) {
        keep = n;
        break;
      }
    }
    const out = held.slice(0, held.length - keep);
    if (mode === 'speech' && out) onText(out);
    held = held.slice(held.length - keep);
    return false;
  }

  return {
    push(delta) {
      if (finished) return;
      held += delta;
      while (step()) {
        // keep going until what is held needs more text
      }
    },
    flush() {
      if (finished) return;
      finished = true;
      // A held tail that never became a tag was speech; a block that never closed is dropped.
      if (mode === 'speech' && held) onText(held);
      held = '';
    },
  };
}
