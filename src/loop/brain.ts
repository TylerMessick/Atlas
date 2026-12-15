import { apiFetch } from '../api';
import type { Connection } from '../connections';

export type Msg = { role: 'user' | 'assistant'; content: string };

/** Asks the brain for a reply, handing over each piece of text as it arrives. */
export async function streamReply(
  messages: Msg[],
  onDelta: (text: string) => void,
  signal: AbortSignal,
  connections: Connection[] = [],
  /** What is kept on his screen, a line each, so the brain can name those graphics exactly. */
  screen = '',
  /** When this visit began. Memory brings back the talks from before it; the ones since are already in `messages`. */
  since = '',
): Promise<string> {
  let zone = '';
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    zone = '';
  }
  const response = await apiFetch('/api/brain', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages, ...(connections.length ? { connections } : {}), ...(zone ? { zone } : {}), ...(screen ? { screen } : {}), ...(since ? { since } : {}) }),
    signal,
  });
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let full = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const text = decoder.decode(value, { stream: true });
    if (text) {
      full += text;
      onDelta(text);
    }
  }
  return full;
}
