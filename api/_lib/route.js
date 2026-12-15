/** What the quick model replies, alone, to hand a turn to the stronger one. */
export const DEEPER = '<deeper/>';

const DEPTH =
  /\b(go|dig|think|look)\s+(deeper|harder)\b|\bthink\s+(it|this|that)\s+through\b|\bdeep\s+dive\b|\bin\s+depth\b|\bwalk\s+me\s+through\b|\bbreak\s+(it|this|that)\s+down\b/i;

/** True when his own words ask for the longer, more careful answer. */
export function wantsDepth(said) {
  return typeof said === 'string' && DEPTH.test(said);
}

/**
 * Passes the quick model's text through, unless it opens with the hand-over
 * marker: then the quick reply is dropped and the deeper answer is streamed in
 * its place. Only the first few characters are ever held back.
 */
export async function* routed(quick, askDeeper) {
  let head = '';
  let decided = false;
  for await (const piece of quick) {
    if (decided) {
      yield piece;
      continue;
    }
    head += piece;
    const start = head.trimStart();
    if (start.startsWith(DEEPER)) {
      await quick.return?.();
      yield* askDeeper();
      return;
    }
    if (DEEPER.startsWith(start)) continue;
    decided = true;
    yield head;
  }
  if (!decided && head.trim()) yield head;
}
