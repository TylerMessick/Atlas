import { afterEach, expect, test, vi } from 'vitest';
import brain from './brain.js';
import earsToken from './ears-token.js';
import speak from './speak.js';
import { resetLibraryCache } from './_lib/library.js';
import image from './image.js';
import { resetPictureCache } from './_lib/pictures.js';
import log from './log.js';
import spotifyCallback from './spotify/callback.js';
import spotifyStart from './spotify/start.js';
import status from './status.js';
import voices from './voices.js';

const call = (path, { method = 'POST', body, key = 'pass' } = {}) =>
  new Request(`https://atlas.test${path}`, {
    method,
    headers: { 'x-atlas-key': key, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

function configure(extra = {}) {
  vi.stubEnv('ATLAS_PASSCODE', 'pass');
  for (const [name, value] of Object.entries(extra)) vi.stubEnv(name, value);
}

/** Stand-in for a provider: answers every outbound fetch with what `respond` returns. */
function provider(respond) {
  const mock = vi.fn(async (url, init) => respond(url, init));
  vi.stubGlobal('fetch', mock);
  return mock;
}

const sseDelta = (text) =>
  `event: content_block_delta\ndata: ${JSON.stringify({
    type: 'content_block_delta',
    index: 0,
    delta: { type: 'text_delta', text },
  })}\n\n`;

function chunked(parts) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
}

const hello = { messages: [{ role: 'user', content: 'Plan my night' }] };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('brain refuses a wrong passcode before calling the model', async () => {
  configure({ ANTHROPIC_API_KEY: 'k' });
  const outbound = provider(() => new Response('{}'));
  const res = await brain.fetch(call('/api/brain', { body: hello, key: 'nope' }));
  expect(res.status).toBe(401);
  expect(outbound).not.toHaveBeenCalled();
});

test('brain says which key is missing', async () => {
  configure();
  const res = await brain.fetch(call('/api/brain', { body: hello }));
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({ error: 'ANTHROPIC_API_KEY is not set' });
});

test('brain streams the model text back even when the first upstream chunk has no text', async () => {
  configure({ ANTHROPIC_API_KEY: 'k' });
  const outbound = provider(
    () =>
      new Response(
        chunked([
          'event: message_start\ndata: {"type":"message_start","message":{"id":"m"}}\n\n',
          sseDelta('On it.'),
          sseDelta(' Two things first.'),
          'event: message_stop\ndata: {"type":"message_stop"}\n\n',
        ]),
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      ),
  );
  const res = await brain.fetch(call('/api/brain', { body: hello }));
  expect(res.status).toBe(200);
  expect(await res.text()).toBe('On it. Two things first.');

  const [url, init] = outbound.mock.calls[0];
  expect(url).toBe('https://api.anthropic.com/v1/messages');
  expect(init.headers['x-api-key']).toBe('k');
  expect(init.headers['anthropic-version']).toBe('2023-06-01');
  const sent = JSON.parse(init.body);
  expect(sent.model).toBe('claude-haiku-5-5');
  expect(sent.max_tokens).toBe(700);
  expect(sent.stream).toBe(true);
  expect(sent.messages).toEqual(hello.messages);
  expect(sent.system).toContain('Atlas');
});

const modelOf = (init) => JSON.parse(init.body).model;

test('brain sends a turn that asks for depth straight to the stronger model', async () => {
  configure({ ANTHROPIC_API_KEY: 'k' });
  const outbound = provider(() => new Response(chunked([sseDelta('Start in 1946.')]), { status: 200 }));
  const res = await brain.fetch(call('/api/brain', { body: { messages: [{ role: 'user', content: 'Walk me through containment.' }] } }));
  expect(await res.text()).toBe('Start in 1946.');
  expect(outbound).toHaveBeenCalledTimes(1);
  const sent = JSON.parse(outbound.mock.calls[0][1].body);
  expect(sent.model).toBe('claude-sonnet-5-5');
  expect(sent.max_tokens).toBe(1200);
  expect(sent.system).toContain('deeper pass');
});

test('brain hands the turn to the stronger model when the quick one asks for it', async () => {
  configure({ ANTHROPIC_API_KEY: 'k' });
  const outbound = provider((url, init) =>
    modelOf(init) === 'claude-haiku-5-5'
      ? new Response(chunked([sseDelta('<deep'), sseDelta('er/>')]), { status: 200 })
      : new Response(chunked([sseDelta('Here is '), sseDelta('the plan.')]), { status: 200 }),
  );
  const res = await brain.fetch(call('/api/brain', { body: { messages: [{ role: 'user', content: 'Should I branch MI or ADA?' }] } }));
  expect(await res.text()).toBe('Here is the plan.');
  expect(outbound.mock.calls.map(([, init]) => modelOf(init))).toEqual(['claude-haiku-5-5', 'claude-sonnet-5-5']);
});

test('brain keeps an ordinary turn on the quick model', async () => {
  configure({ ANTHROPIC_API_KEY: 'k' });
  const outbound = provider(() => new Response(chunked([sseDelta('Seven thirty.')]), { status: 200 }));
  const res = await brain.fetch(call('/api/brain', { body: { messages: [{ role: 'user', content: 'When do I start?' }] } }));
  expect(await res.text()).toBe('Seven thirty.');
  expect(outbound.mock.calls.map(([, init]) => modelOf(init))).toEqual(['claude-haiku-5-5']);
  expect(JSON.parse(outbound.mock.calls[0][1].body).system).toContain('<deeper/>');
  expect(JSON.parse(outbound.mock.calls[0][1].body).system).not.toContain('<log>');
  expect(JSON.parse(outbound.mock.calls[0][1].body).system).not.toContain('<music>');
});

test('brain gives the model his synced records when the store key is set', async () => {
  resetLibraryCache();
  configure({ ANTHROPIC_API_KEY: 'k', SUPABASE_SECRET_KEY: 's' });
  const outbound = provider((url) =>
    String(url).includes('/rest/v1/atlas_library')
      ? Response.json([{ title: 'Tyler Fitness Tracker', content: 'Bench 185 x 5', synced_at: '2026-12-15T18:00:00Z' }])
      : new Response(chunked([sseDelta('One eighty five.')]), { status: 200 }),
  );
  const res = await brain.fetch(call('/api/brain', { body: { messages: [{ role: 'user', content: 'What did I bench?' }] } }));
  expect(await res.text()).toBe('One eighty five.');
  const model = outbound.mock.calls.find(([url]) => String(url).includes('anthropic.com'));
  expect(JSON.parse(model[1].body).system).toContain('Bench 185 x 5');
  expect(JSON.parse(model[1].body).system).toContain('<log>');
  expect(JSON.parse(model[1].body).system).not.toContain('You cannot see his calendar');
  expect(JSON.parse(model[1].body).system).toContain('synced copies of his calendar');
  resetLibraryCache();
});

test('brain tells the model it can control music only when Spotify is set up', async () => {
  resetLibraryCache();
  configure({ ANTHROPIC_API_KEY: 'k', SUPABASE_SECRET_KEY: 's', SPOTIFY_CLIENT_ID: 'cid', SPOTIFY_CLIENT_SECRET: 'sec' });
  const outbound = provider((url) =>
    String(url).includes('/rest/v1/atlas_library') ? Response.json([]) : new Response(chunked([sseDelta('Paused.')]), { status: 200 }),
  );
  await brain.fetch(call('/api/brain', { body: { messages: [{ role: 'user', content: 'Pause the music' }] } }));
  const model = outbound.mock.calls.find(([url]) => String(url).includes('anthropic.com'));
  expect(JSON.parse(model[1].body).system).toContain('<music>');
  resetLibraryCache();
});

test('brain leaves web search out when it is switched off', async () => {
  configure({ ANTHROPIC_API_KEY: 'k', ATLAS_WEB_SEARCH: 'off' });
  const outbound = provider(() => new Response(chunked([sseDelta('Hi.')]), { status: 200 }));
  await brain.fetch(call('/api/brain', { body: { messages: [{ role: 'user', content: 'Hi' }] } }));
  const sent = JSON.parse(outbound.mock.calls[0][1].body);
  expect(sent.tools).toBeUndefined();
  expect(sent.system).not.toContain('search the web');
});

test('brain hands his connections to the model as MCP servers', async () => {
  configure({ ANTHROPIC_API_KEY: 'k' });
  const outbound = provider(() => new Response(chunked([sseDelta('Checking.')]), { status: 200 }));
  const body = {
    messages: [{ role: 'user', content: 'How far did I run?' }],
    connections: [{ name: 'Strava', url: 'https://strava.example.com/mcp', token: 'abc' }],
  };
  const res = await brain.fetch(call('/api/brain', { body }));
  expect(res.status).toBe(200);
  const [, init] = outbound.mock.calls[0];
  expect(init.headers['anthropic-beta']).toBe('mcp-client-2025-11-20');
  const sent = JSON.parse(init.body);
  expect(sent.mcp_servers).toEqual([{ type: 'url', name: 'strava', url: 'https://strava.example.com/mcp', authorization_token: 'abc' }]);
  expect(sent.tools).toEqual([{ type: 'web_search_20250305', name: 'web_search', max_uses: 2 }, { type: 'mcp_toolset', mcp_server_name: 'strava' }]);
  expect(sent.system).toContain('Strava');
  expect(sent.system).toContain('never spend money');
});

test('brain sends no MCP fields when he has no connections', async () => {
  configure({ ANTHROPIC_API_KEY: 'k' });
  const outbound = provider(() => new Response(chunked([sseDelta('Hi.')]), { status: 200 }));
  await brain.fetch(call('/api/brain', { body: { messages: [{ role: 'user', content: 'Hi' }] } }));
  const [, init] = outbound.mock.calls[0];
  const sent = JSON.parse(init.body);
  expect(init.headers['anthropic-beta']).toBeUndefined();
  expect(sent.mcp_servers).toBeUndefined();
  expect(sent.tools).toEqual([{ type: 'web_search_20250305', name: 'web_search', max_uses: 2 }]);
  expect(sent.system).toContain('search the web');
});

test('brain refuses a connection that is not https before calling the model', async () => {
  configure({ ANTHROPIC_API_KEY: 'k' });
  const outbound = provider(() => new Response('', { status: 200 }));
  const res = await brain.fetch(
    call('/api/brain', { body: { messages: [{ role: 'user', content: 'Hi' }], connections: [{ name: 'X', url: 'http://x.example.com' }] } }),
  );
  expect(res.status).toBe(400);
  expect(outbound).not.toHaveBeenCalled();
});

test('log queues what he asked to record', async () => {
  configure({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 's' });
  const outbound = provider(() => new Response(null, { status: 201 }));
  const res = await log.fetch(call('/api/log', { body: { text: ' Bench 185 x 5 ' } }));
  expect(res.status).toBe(200);
  const [url, init] = outbound.mock.calls[0];
  expect(url).toBe('https://x.supabase.co/rest/v1/atlas_outbox');
  expect(init.headers.apikey).toBe('s');
  expect(JSON.parse(init.body)).toEqual({ kind: 'fitness-log', payload: 'Bench 185 x 5' });
});

test('log refuses empty or oversized text before touching the store', async () => {
  configure({ SUPABASE_SECRET_KEY: 's' });
  const outbound = provider(() => new Response(null, { status: 201 }));
  for (const text of ['', '   ', 'x'.repeat(501), 42]) {
    const res = await log.fetch(call('/api/log', { body: { text } }));
    expect(res.status).toBe(400);
  }
  expect(outbound).not.toHaveBeenCalled();
});

test('log says so when the store key is missing', async () => {
  configure();
  const res = await log.fetch(call('/api/log', { body: { text: 'Bench 185 x 5' } }));
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({ error: 'SUPABASE_SECRET_KEY is not set' });
});

test('spotify sign-in hands back the Spotify address when the keys are set, and says so when they are not', async () => {
  configure({ SPOTIFY_CLIENT_ID: 'cid', SPOTIFY_CLIENT_SECRET: 'sec', SUPABASE_SECRET_KEY: 's' });
  const res = await spotifyStart.fetch(call('/api/spotify/start'));
  expect(res.status).toBe(200);
  expect((await res.json()).url).toContain('https://accounts.spotify.com/authorize?');
  vi.unstubAllEnvs();
  configure();
  expect((await spotifyStart.fetch(call('/api/spotify/start'))).status).toBe(500);
});

test('spotify callback refuses a state it did not issue', async () => {
  configure({ SPOTIFY_CLIENT_ID: 'cid', SPOTIFY_CLIENT_SECRET: 'sec', SUPABASE_SECRET_KEY: 's' });
  const outbound = provider(() => new Response(null, { status: 200 }));
  const res = await spotifyCallback.fetch(new Request('https://atlas.test/api/spotify/callback?code=abc&state=123.bad'));
  expect(res.status).toBe(400);
  expect(outbound).not.toHaveBeenCalled();
});

test('status says which keys are set without revealing them', async () => {
  configure({ ANTHROPIC_API_KEY: 'k', ELEVENLABS_API_KEY: '' });
  const res = await status.fetch(call('/api/status', { method: 'GET' }));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ claude: true, elevenlabs: false, fish: false, library: false, spotify: false });
});

test('status counts the ElevenLabs key under either spelling', async () => {
  configure({ ELEVEN_LABS_API_KEY: 'k' });
  const res = await status.fetch(call('/api/status', { method: 'GET' }));
  expect((await res.json()).elevenlabs).toBe(true);
});

test('status is locked like everything else', async () => {
  configure();
  const res = await status.fetch(call('/api/status', { method: 'GET', key: 'wrong' }));
  expect(res.status).toBe(401);
});

test('brain passes on the model provider status and message', async () => {
  configure({ ANTHROPIC_API_KEY: 'bad' });
  provider(
    () =>
      new Response(
        JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }),
        { status: 401 },
      ),
  );
  const res = await brain.fetch(call('/api/brain', { body: hello }));
  expect(res.status).toBe(401);
  expect(await res.json()).toEqual({ error: 'Claude: invalid x-api-key' });
});

test('brain drops leading assistant turns so the conversation starts with the user', async () => {
  configure({ ANTHROPIC_API_KEY: 'k' });
  const outbound = provider(() => new Response(chunked([sseDelta('Yes.')]), { status: 200 }));
  const messages = [
    { role: 'assistant', content: 'Earlier reply' },
    { role: 'user', content: 'Next question' },
  ];
  await (await brain.fetch(call('/api/brain', { body: { messages } }))).text();
  expect(JSON.parse(outbound.mock.calls[0][1].body).messages).toEqual([
    { role: 'user', content: 'Next question' },
  ]);
});

test.each([
  ['messages is not a list', { messages: 'hi' }],
  ['a role the model does not accept', { messages: [{ role: 'system', content: 'x' }] }],
  ['a message over 4000 characters', { messages: [{ role: 'user', content: 'a'.repeat(4001) }] }],
  ['more than 40 messages', { messages: Array.from({ length: 41 }, () => ({ role: 'user', content: 'x' })) }],
  ['a conversation that ends on Atlas', { messages: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'y' }] }],
])('brain refuses %s', async (_name, body) => {
  configure({ ANTHROPIC_API_KEY: 'k' });
  const outbound = provider(() => new Response('{}'));
  const res = await brain.fetch(call('/api/brain', { body }));
  expect(res.status).toBe(400);
  expect(outbound).not.toHaveBeenCalled();
});

test('speak pipes the provider audio through as mp3', async () => {
  configure({ ELEVENLABS_API_KEY: 'e' });
  provider(() => new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
  const res = await speak.fetch(call('/api/speak', { body: { provider: 'elevenlabs', text: 'Hello there.' } }));
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('audio/mpeg');
  expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3]);
});

test('speak reports a refused voice with the provider status and message', async () => {
  configure({ ELEVENLABS_API_KEY: 'e' });
  provider(
    () =>
      new Response(
        JSON.stringify({ detail: { status: 'voice_not_allowed', message: 'This voice is not available on your plan' } }),
        { status: 403 },
      ),
  );
  const res = await speak.fetch(call('/api/speak', { body: { provider: 'elevenlabs', text: 'Hello there.' } }));
  expect(res.status).toBe(403);
  expect(await res.json()).toEqual({ error: 'ElevenLabs: This voice is not available on your plan' });
});

test('speak refuses bad input before calling the provider', async () => {
  configure({ ELEVENLABS_API_KEY: 'e' });
  const outbound = provider(() => new Response('x'));
  const res = await speak.fetch(
    call('/api/speak', { body: { provider: 'elevenlabs', text: 'Hi there.', voiceId: '../x' } }),
  );
  expect(res.status).toBe(400);
  expect(outbound).not.toHaveBeenCalled();
});

test('ears-token asks ElevenLabs for a single-use token and returns only the token', async () => {
  configure({ ELEVENLABS_API_KEY: 'e' });
  const outbound = provider(() => new Response(JSON.stringify({ token: 'tok_123', other: 'x' }), { status: 200 }));
  const res = await earsToken.fetch(call('/api/ears-token'));
  expect(await res.json()).toEqual({ token: 'tok_123' });
  const [url, init] = outbound.mock.calls[0];
  expect(url).toBe('https://api.elevenlabs.io/v1/single-use-token/realtime_scribe');
  expect(init.method).toBe('POST');
  expect(init.headers['xi-api-key']).toBe('e');
});

test('voices returns id and name pairs from the ElevenLabs account', async () => {
  configure({ ELEVENLABS_API_KEY: 'e' });
  provider(
    () =>
      new Response(
        JSON.stringify({ voices: [{ voice_id: 'abc12345', name: 'Duke', category: 'professional' }] }),
        { status: 200 },
      ),
  );
  const res = await voices.fetch(call('/api/voices', { method: 'GET' }));
  expect(await res.json()).toEqual([{ id: 'abc12345', name: 'Duke' }]);
});

test('every function refuses a wrong passcode', async () => {
  configure({ ANTHROPIC_API_KEY: 'k', ELEVENLABS_API_KEY: 'e' });
  const outbound = provider(() => new Response('{}'));
  const results = await Promise.all([
    speak.fetch(call('/api/speak', { body: { provider: 'elevenlabs', text: 'Hi there.' }, key: 'nope' })),
    earsToken.fetch(call('/api/ears-token', { key: 'nope' })),
    voices.fetch(call('/api/voices', { method: 'GET', key: 'nope' })),
  ]);
  expect(results.map((r) => r.status)).toEqual([401, 401, 401]);
  expect(outbound).not.toHaveBeenCalled();
});

const wikiAnswer = () =>
  Response.json({ query: { pages: [{ pageid: 1, index: 1, title: 'Eiffel Tower', fullurl: 'https://en.wikipedia.org/wiki/Eiffel_Tower', thumbnail: { source: 'https://upload.wikimedia.org/e.jpg', width: 640, height: 853 } }] } });

test('image lookup needs the passcode and something to look up', async () => {
  configure();
  resetPictureCache();
  const outbound = provider(wikiAnswer);
  expect((await image.fetch(call('/api/image?q=Eiffel%20Tower', { method: 'GET', key: 'nope' }))).status).toBe(401);
  expect((await image.fetch(call('/api/image?q=', { method: 'GET' }))).status).toBe(400);
  expect((await image.fetch(call('/api/image?q=x', { method: 'POST', body: {} }))).status).toBe(405);
  expect(outbound).not.toHaveBeenCalled();
});

test('image lookup answers with the picture and where it came from', async () => {
  configure();
  resetPictureCache();
  provider(wikiAnswer);
  const res = await image.fetch(call('/api/image?q=Eiffel%20Tower', { method: 'GET' }));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ url: 'https://upload.wikimedia.org/e.jpg', title: 'Eiffel Tower', page: 'https://en.wikipedia.org/wiki/Eiffel_Tower', width: 640, height: 853 });
});

test('image lookup says so plainly when there is no picture', async () => {
  configure();
  resetPictureCache();
  provider(() => Response.json({ batchcomplete: true }));
  const res = await image.fetch(call('/api/image?q=zzzz', { method: 'GET' }));
  expect(res.status).toBe(404);
  expect((await res.json()).error).toBe('No picture found');
});

test('the brain is told the date where he is and what is kept on his screen', async () => {
  configure({ ANTHROPIC_API_KEY: 'k' });
  resetLibraryCache();
  const outbound = provider(() => new Response(chunked([sseDelta('Okay.')]), { headers: { 'content-type': 'text/event-stream' } }));
  const res = await brain.fetch(call('/api/brain', { body: { ...hello, zone: 'America/New_York', screen: 'tracker "Lifting": 3 days in a row\u0000\nlist "Packing"' } }));
  expect(res.status).toBe(200);
  await res.text();
  const system = JSON.parse(outbound.mock.calls.at(-1)[1].body).system;
  expect(system).toMatch(/Right now it is \w+day, \w+ \d{1,2}, \d{4}/);
  expect(system).toContain('(America/New_York)');
  expect(system).toContain('tracker "Lifting": 3 days in a row\nlist "Packing"');
});

test('a screen description that is not text, or a made-up time zone, is ignored rather than trusted', async () => {
  configure({ ANTHROPIC_API_KEY: 'k' });
  resetLibraryCache();
  const outbound = provider(() => new Response(chunked([sseDelta('Okay.')]), { headers: { 'content-type': 'text/event-stream' } }));
  const res = await brain.fetch(call('/api/brain', { body: { ...hello, zone: 'Mars/Olympus', screen: { evil: true } } }));
  expect(res.status).toBe(200);
  await res.text();
  const system = JSON.parse(outbound.mock.calls.at(-1)[1].body).system;
  expect(system).toContain('Right now it is');
  expect(system).not.toContain('Mars');
  expect(system).not.toContain('Kept on his screen');
});
