/**
 * Pulls the text out of an Anthropic Messages event stream. Chunks arrive at
 * arbitrary byte boundaries, so anything after the last newline is held until
 * the rest of its line shows up.
 */
export function createSseTextParser() {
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
        } else if (event.type === 'error') {
          throw new Error(event.error?.message ?? 'The model returned an error');
        }
      }
      return texts;
    },
  };
}
