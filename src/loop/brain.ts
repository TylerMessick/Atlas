import { apiFetch } from '../api';

export type Msg = { role: 'user' | 'assistant'; content: string };

/** Asks the brain for a reply, handing over each piece of text as it arrives. */
export async function streamReply(
  messages: Msg[],
  onDelta: (text: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const response = await apiFetch('/api/brain', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages }),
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
