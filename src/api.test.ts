import { afterEach, expect, test, vi } from 'vitest';
import { apiFetch } from './api';
import { streamReply } from './loop/brain';

function browser(passcode: string, respond: (url: string, init: RequestInit) => Response) {
  const store = new Map<string, string>([['atlas.key', passcode]]);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  });
  const mock = vi.fn(async (url: string, init: RequestInit) => respond(url, init));
  vi.stubGlobal('fetch', mock);
  return mock;
}

afterEach(() => vi.unstubAllGlobals());

test('sends the saved passcode with every request', async () => {
  const outbound = browser('my-pass', () => new Response('ok'));
  await apiFetch('/api/voices');
  const headers = new Headers(outbound.mock.calls[0][1].headers);
  expect(headers.get('x-atlas-key')).toBe('my-pass');
});

test('throws the message the server sent when a request fails', async () => {
  browser('my-pass', () => new Response(JSON.stringify({ error: 'ELEVENLABS_API_KEY is not set' }), { status: 500 }));
  await expect(apiFetch('/api/voices')).rejects.toThrow('ELEVENLABS_API_KEY is not set');
});

test('falls back to the status when a failed response has no message', async () => {
  browser('my-pass', () => new Response('<html>bad gateway</html>', { status: 502 }));
  await expect(apiFetch('/api/voices')).rejects.toThrow('Request failed (502)');
});

test('streamReply hands over each piece as it arrives and returns the whole reply', async () => {
  const encoder = new TextEncoder();
  const outbound = browser(
    'my-pass',
    () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode('On it.'));
            controller.enqueue(encoder.encode(' Two things first.'));
            controller.close();
          },
        }),
      ),
  );
  const pieces: string[] = [];
  const messages = [{ role: 'user' as const, content: 'Plan my night' }];
  const full = await streamReply(messages, (t) => pieces.push(t), new AbortController().signal);
  expect(full).toBe('On it. Two things first.');
  expect(pieces.join('')).toBe(full);
  expect(pieces.length).toBeGreaterThanOrEqual(1);
  expect(outbound.mock.calls[0][0]).toBe('/api/brain');
  // His time zone always goes along, so the brain knows what day it is where he is.
  const sent = JSON.parse(outbound.mock.calls[0][1].body as string);
  expect(sent.messages).toEqual(messages);
  expect(typeof sent.zone).toBe('string');
  expect(sent.screen).toBeUndefined();

  await streamReply(messages, () => {}, new AbortController().signal, [], 'tracker "Lifting": 3 days in a row');
  expect(JSON.parse(outbound.mock.calls[1][1].body as string).screen).toBe('tracker "Lifting": 3 days in a row');
});
