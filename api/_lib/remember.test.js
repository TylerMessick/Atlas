import { expect, test, vi } from 'vitest';
import { explicitAsk, keepFromReply, keeping, memoryTags } from './remember.js';

test('a plain ask to remember keeps his own words as a fact', () => {
  expect(explicitAsk('Remember that my 5K PR is 19:58.')).toEqual({ kind: 'fact', text: 'My 5K PR is 19:58.' });
  expect(explicitAsk('Atlas, can you remember my mom’s birthday is March 3')).toEqual({ kind: 'fact', text: 'My mom’s birthday is March 3.' });
  expect(explicitAsk("hey atlas don't forget I have a dentist appointment Friday")).toEqual({ kind: 'fact', text: 'I have a dentist appointment Friday.' });
});

test('a standing instruction is kept as a rule', () => {
  expect(explicitAsk('From now on keep answers under two sentences')).toEqual({ kind: 'rule', text: 'From now on keep answers under two sentences.' });
  expect(explicitAsk('remember to always show pace in min per mile')).toEqual({ kind: 'rule', text: 'Always show pace in min per mile.' });
  expect(explicitAsk('Never use the word battle rhythm')).toEqual({ kind: 'rule', text: 'Never use the word battle rhythm.' });
});

test('questions and ordinary talk are not asks to remember', () => {
  expect(explicitAsk('Do you remember what I said yesterday?')).toBeNull();
  expect(explicitAsk('show me a list of all my runs')).toBeNull();
  expect(explicitAsk('remember')).toBeNull();
  expect(explicitAsk('Always?')).toBeNull();
});

test('remember and forget blocks are read from a finished reply', () => {
  const reply = 'Got it. <remember>{"kind":"fact","text":"His bike is a Trek."}</remember> <forget>{"id":4}</forget> <remember>not json</remember>';
  expect(memoryTags(reply)).toEqual([
    { tag: 'remember', note: { kind: 'fact', text: 'His bike is a Trek.' } },
    { tag: 'forget', id: 4 },
  ]);
});

function store(initial = []) {
  const rows = [...initial];
  const fetcher = vi.fn(async (url, init = {}) => {
    if (String(url).includes('atlas_memory?select')) return Response.json(rows);
    if (init.method === 'POST') {
      const body = JSON.parse(init.body);
      const row = { id: rows.length + 10, kind: body.kind, body: body.body };
      rows.push(row);
      return Response.json([row]);
    }
    if (init.method === 'DELETE') return new Response(null, { status: 204 });
    return new Response('no', { status: 404 });
  });
  return { rows, fetcher };
}

const env = { SUPABASE_SECRET_KEY: 's', SUPABASE_URL: 'https://example.supabase.co' };

test('a tagged note is saved once, and a repeat of a saved one is not', async () => {
  const { rows, fetcher } = store([{ id: 1, kind: 'fact', body: 'His bike is a Trek.' }]);
  const done = await keepFromReply('Noted. <remember>{"kind":"fact","text":"His bike is a trek"}</remember><remember>{"kind":"rule","text":"Keep it short."}</remember>', 'whatever', env, fetcher);
  expect(done).toMatchObject({ saved: 1, fallback: false, failed: 0 });
  expect(rows.map((r) => r.body)).toEqual(['His bike is a Trek.', 'Keep it short.']);
});

test('his own words are saved when the reply forgot the tag', async () => {
  const { rows, fetcher } = store();
  const done = await keepFromReply('Got it.', 'Remember that I swim Fridays at 5:30', env, fetcher);
  expect(done).toMatchObject({ saved: 1, fallback: true });
  expect(rows[0]).toMatchObject({ kind: 'fact', body: 'I swim Fridays at 5:30.' });
});

test('a forget block drops the note', async () => {
  const { fetcher } = store([{ id: 4, kind: 'fact', body: 'Old.' }]);
  const done = await keepFromReply('Dropped. <forget>{"id":4}</forget>', 'forget that', env, fetcher);
  expect(done).toMatchObject({ dropped: 1 });
  expect(fetcher.mock.calls.some(([url, init]) => init?.method === 'DELETE' && String(url).includes('id=eq.4'))).toBe(true);
});

test('the reply streams through untouched and memory is kept after it', async () => {
  async function* pieces() {
    yield 'Got ';
    yield 'it. <remember>{"kind":"fact","text":"A."}</remember>';
  }
  const keep = vi.fn(async () => ({ saved: 1 }));
  const saveExchange = vi.fn(async () => ({ ok: true }));
  const report = vi.fn();
  const out = [];
  for await (const piece of keeping(pieces(), 'remember A', true, report, keep, saveExchange)) out.push(piece);
  expect(out.join('')).toBe('Got it. <remember>{"kind":"fact","text":"A."}</remember>');
  expect(keep).toHaveBeenCalledWith('Got it. <remember>{"kind":"fact","text":"A."}</remember>', 'remember A');
  expect(saveExchange).toHaveBeenCalledWith({ said: 'remember A', reply: 'Got it.' });
  expect(report).toHaveBeenCalledWith({ saved: 1, talk: 'saved' });
});

test('a reply he cuts off is still kept up to where it stopped', async () => {
  async function* pieces() {
    yield 'First part. ';
    yield 'Second part.';
  }
  const saveExchange = vi.fn(async () => ({ ok: true }));
  const flow = keeping(pieces(), 'tell me', true, () => {}, async () => ({}), saveExchange);
  await flow.next();
  await flow.return(undefined);
  expect(saveExchange).toHaveBeenCalledWith({ said: 'tell me', reply: 'First part.' });
});

test('junk is not saved as a memory', () => {
  expect(explicitAsk('Remember what I said about my mile time?')).toBeNull();
  expect(explicitAsk("Never mind, let's talk about my run plan today")).toBeNull();
  expect(explicitAsk('remember to call mom')).toBeNull();
  expect(explicitAsk('save this card for later')).toBeNull();
  expect(explicitAsk('Note the time')).toBeNull();
});
