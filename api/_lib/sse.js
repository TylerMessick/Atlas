/**
 * Pulls the text out of an Anthropic Messages event stream. Chunks arrive at
 * arbitrary byte boundaries, so anything after the last newline is held until
 * the rest of its line shows up.
 *
 * `seen` is filled in along the way with how the reply was built and why it
 * stopped: the kinds of block it had, the stop reason and the output size.
 * None of its words. That is what explains a reply that comes back empty.
 */
export function createSseTextParser(seen = {}) {
  let buffer = '';
  return {
    feed(chunk) {
      buffer += chunk;
      const texts = [];
      for (let newline = buffer.indexOf('\n'); newline !== -1; newline = buffer.indexOf('\n')) {
        const line = buffer.slice(0, newline).replace(/\r$/, '');
        buffer = buffer.slice(newline + 1);
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let event;
        try {
          event = JSON.parse(payload);
        } catch {
          continue;
        }
        if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
          texts.push(event.delta.text);
        } else if (event.type === 'content_block_start' && typeof event.content_block?.type === 'string') {
          const block = event.content_block;
          const kind = typeof block.name === 'string' ? `${block.type}:${block.name}` : block.type;
          seen.blocks = [...(seen.blocks ?? []), kind.slice(0, 60)].slice(0, 12);
        } else if (event.type === 'message_delta') {
          if (typeof event.delta?.stop_reason === 'string') seen.stop = event.delta.stop_reason;
          if (typeof event.usage?.output_tokens === 'number') seen.out = event.usage.output_tokens;
        } else if (event.type === 'error') {
          throw new Error(event.error?.message ?? 'The model returned an error');
        }
      }
      return texts;
    },
  };
}
