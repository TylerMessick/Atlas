import { beforeEach, expect, test, vi } from 'vitest';
import { addNote, cleanNote, cleanSince, cleanTalk, forgetTalks, formatMemory, listNotes, listTalks, loadMemory, recallTerms, removeNote, resetMemoryCache, saveTalk } from './memory.js';

const env = { SUPABASE_SECRET_KEY: 'secret', SUPABASE_URL: 'https://store.test' };
const since = '2026-12-15T19:00:00.000Z';

/** A stand-in store: answers by which table or function the request names. */
function store(answers = {}) {
  return vi.fn(async (url, init = {}) => {
    const path = new URL(url).pathname.split('/').pop();
    const answer = answers[path];
    if (typeof answer === 'function') return answer(url, init);
    return Response.json(answer ?? []);
  });
}

beforeEach(() => resetMemoryCache());

test('a rule or a thing to remember is tidied, and anything else is refused', () => {
  expect(cleanNote({ kind: 'rule', text: '  Keep answers   short.  ' })).toEqual({ kind: 'rule', text: 'Keep answers short.' });
  expect(cleanNote({ kind: 'fact', text: 'ACFT is on January 12.' })).toEqual({ kind: 'fact', text: 'ACFT is on January 12.' });
  expect(cleanNote({ kind: 'order', text: 'x' })).toBeNull();
  expect(cleanNote({ kind: 'rule', text: '' })).toBeNull();
  expect(cleanNote({ kind: 'rule', text: 42 })).toBeNull();
  expect(cleanNote({ kind: 'rule', text: 'x'.repeat(401) })).toBeNull();
  expect(cleanNote(null)).toBeNull();
});

test('an exchange is kept as said and answered; a tap on the screen is not a talk', () => {
  expect(cleanTalk({ said: ' Plan my night ', reply: 'Reading first.' })).toEqual({ said: 'Plan my night', reply: 'Reading first.' });
  expect(cleanTalk({ said: 'Hello' })).toEqual({ said: 'Hello', reply: '' });
  expect(cleanTalk({ said: '(screen) The timer finished.', reply: 'Time.' })).toBeNull();
  expect(cleanTalk({ said: '', reply: 'x' })).toBeNull();
  expect(cleanTalk({ said: 'x'.repeat(5000), reply: 'y'.repeat(9000) })).toEqual({ said: 'x'.repeat(4000), reply: 'y'.repeat(6000) });
});

test('the start of this visit is a real time that is not in the future', () => {
  const now = new Date('2026-12-15T20:00:00Z');
  expect(cleanSince(since, now)).toBe(since);
  expect(cleanSince('2030-01-01T00:00:00Z', now)).toBe(now.toISOString());
  expect(cleanSince('yesterday', now)).toBe(now.toISOString());
  expect(cleanSince(undefined, now)).toBe(now.toISOString());
});

test('picks the words worth looking up from what he said', () => {
  expect(recallTerms('What did we decide about the Ironman training plan?')).toBe('decide or ironman or training or plan');
  expect(recallTerms('ok so what is it')).toBe('');
  expect(recallTerms('squat squat SQUAT numbers')).toBe('squat or numbers');
  expect(recallTerms(`one's "quoted" (odd) -minus`)).toBe('quoted or minus');
  expect(recallTerms('alpha bravo charlie delta echo foxtrot golf hotel india juliet').split(' or ')).toHaveLength(8);
});

test('rules and things to remember are read from the store, in the order he gave them', async () => {
  const fetcher = store({ atlas_memory: [{ id: 3, kind: 'rule', body: 'No small talk.' }, { id: 2, kind: 'fact', body: 'ACFT January 12.' }, { id: 1, kind: 'rule', body: 'Be brief.' }] });
  expect(await listNotes(env, fetcher)).toEqual({ rules: [{ id: 1, text: 'Be brief.' }, { id: 3, text: 'No small talk.' }], facts: [{ id: 2, text: 'ACFT January 12.' }] });
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toContain('https://store.test/rest/v1/atlas_memory?');
  expect(init.headers.apikey).toBe('secret');
});

test('adding, removing and saving go to the right place and report failure plainly', async () => {
  const fetcher = store({ atlas_memory: () => Response.json([{ id: 9 }], { status: 201 }), atlas_talks: () => new Response(null, { status: 201 }) });
  expect(await addNote({ kind: 'rule', text: 'Be brief.' }, env, fetcher)).toEqual({ ok: true, id: 9 });
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ kind: 'rule', body: 'Be brief.' });

  expect(await removeNote(9, env, fetcher)).toEqual({ ok: true });
  expect(fetcher.mock.calls[1][0]).toContain('atlas_memory?id=eq.9');
  expect(fetcher.mock.calls[1][1].method).toBe('DELETE');
  expect((await removeNote('9; drop', env, fetcher)).ok).toBe(false);

  expect(await saveTalk({ said: 'Hello', reply: 'Hi.' }, env, fetcher)).toEqual({ ok: true });
  expect(JSON.parse(fetcher.mock.calls.at(-1)[1].body)).toEqual({ said: 'Hello', reply: 'Hi.' });

  const down = store({ atlas_memory: () => new Response('no', { status: 500 }) });
  expect(await addNote({ kind: 'rule', text: 'x' }, env, down)).toEqual({ ok: false, status: 502, error: 'Memory store: request failed (500)' });
  expect(await addNote({ kind: 'rule', text: 'x' }, {}, down)).toEqual({ ok: false, status: 500, error: 'SUPABASE_SECRET_KEY is not set' });
});

test('lists the latest talks with how many are saved, and can forget them all', async () => {
  const fetcher = store({
    atlas_talks: (url, init) =>
      init.method === 'DELETE'
        ? new Response(null, { status: 204 })
        : Response.json([{ id: 2, said: 'B', reply: 'b', at: '2026-12-15T18:00:00Z' }], { headers: { 'content-range': '0-0/41' } }),
  });
  expect(await listTalks(30, env, fetcher)).toEqual({ count: 41, latest: [{ id: 2, said: 'B', reply: 'b', at: '2026-12-15T18:00:00Z' }] });
  expect(await forgetTalks(env, fetcher)).toEqual({ ok: true });
  expect(fetcher.mock.calls.at(-1)[1].method).toBe('DELETE');
  // A delete must always name which rows, or the store refuses it.
  expect(fetcher.mock.calls.at(-1)[0]).toContain('id=gt.0');
});

const recentRows = [
  { id: 8, said: 'Newest before this visit', reply: 'r8', at: '2026-12-15T18:00:00Z' },
  { id: 7, said: 'Older', reply: 'r7', at: '2026-12-14T02:00:00Z' },
];

test('memory for a turn: his notes, the latest talks not already in the conversation oldest first, and older ones that match', async () => {
  const fetcher = store({
    atlas_memory: [{ id: 1, kind: 'rule', body: 'Be brief.' }],
    atlas_talks: recentRows,
    atlas_recall: [{ id: 7, said: 'Older', reply: 'r7', at: '2026-12-14T02:00:00Z' }, { id: 2, said: 'Ironman plan', reply: 'Swim first.', at: '2026-11-30T15:00:00Z' }],
  });
  const memory = await loadMemory({ since, question: 'What about the Ironman plan?' }, env, fetcher);
  expect(memory.rules).toEqual([{ id: 1, text: 'Be brief.' }]);
  expect(memory.recent.map((t) => t.id)).toEqual([7, 8]);
  // One already among the recent talks is not repeated.
  expect(memory.recalled.map((t) => t.id)).toEqual([2]);

  const recentCall = fetcher.mock.calls.find(([url]) => String(url).includes('/atlas_talks?'));
  expect(decodeURIComponent(recentCall[0])).toContain('order=at.desc');

  // A talk that is still in the conversation being answered is not repeated as an earlier one.
  resetMemoryCache();
  const again = await loadMemory({ since, question: 'ok', said: ['newest before this VISIT'] }, env, fetcher);
  expect(again.recent.map((t) => t.id)).toEqual([7]);
  const recallCall = fetcher.mock.calls.find(([url]) => String(url).includes('/rpc/atlas_recall'));
  expect(JSON.parse(recallCall[1].body)).toEqual({ q: 'ironman or plan', before: since, n: 5 });
});

test('nothing worth looking up means no lookup, and a slow or broken store never holds up the answer', async () => {
  const quiet = store({ atlas_talks: recentRows });
  await loadMemory({ since, question: 'ok' }, env, quiet);
  expect(quiet.mock.calls.some(([url]) => String(url).includes('atlas_recall'))).toBe(false);

  resetMemoryCache();
  const slow = store({ atlas_talks: recentRows, atlas_recall: () => new Promise((resolve) => setTimeout(() => resolve(Response.json([{ id: 2, said: 'x', reply: 'y', at: since }])), 200)) });
  const memory = await loadMemory({ since, question: 'Ironman plan' }, env, slow, 20);
  expect(memory.recalled).toEqual([]);
  expect(memory.recent).toHaveLength(2);

  resetMemoryCache();
  const broken = vi.fn(async () => {
    throw new Error('offline');
  });
  expect(await loadMemory({ since, question: 'Ironman plan' }, env, broken)).toEqual({ rules: [], facts: [], recent: [], recalled: [] });
  expect(await loadMemory({ since, question: 'Ironman plan' }, {}, broken)).toEqual({ rules: [], facts: [], recent: [], recalled: [] });
});

test('his notes and the talks before this visit are asked for once, not on every turn', async () => {
  const fetcher = store({ atlas_memory: [], atlas_talks: recentRows });
  await loadMemory({ since, question: 'ok' }, env, fetcher);
  await loadMemory({ since, question: 'ok' }, env, fetcher);
  expect(fetcher).toHaveBeenCalledTimes(2);
  // Something he just added shows up at once.
  await addNote({ kind: 'rule', text: 'New.' }, env, store({ atlas_memory: () => Response.json([{ id: 4 }]) }));
  await loadMemory({ since, question: 'ok' }, env, fetcher);
  expect(fetcher).toHaveBeenCalledTimes(3);
});

test('what the brain is given: numbered notes it can drop by number, then talks with when they happened', () => {
  const text = formatMemory(
    {
      rules: [{ id: 1, text: 'Be brief.' }],
      facts: [{ id: 2, text: 'ACFT January 12.' }],
      recent: [{ id: 7, said: 'Plan my night', reply: 'Reading first.', at: '2026-12-15T01:30:00Z' }],
      recalled: [{ id: 2, said: 'Ironman plan', reply: 'Swim first.', at: '2026-11-30T15:00:00Z' }],
    },
    'America/New_York',
  );
  expect(text).toContain('[1] Be brief.');
  expect(text).toContain('[2] ACFT January 12.');
  expect(text).toContain('Dec 14, 8:30 PM. He said: Plan my night You said: Reading first.');
  expect(text).toContain('Nov 30');
  expect(text.indexOf('Be brief')).toBeLessThan(text.indexOf('Plan my night'));
  expect(formatMemory({ rules: [], facts: [], recent: [], recalled: [] })).toBe('');
});

test('a long history is trimmed from the oldest end so the newest talks always fit', () => {
  const recent = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, said: `talk ${i + 1} ${'s'.repeat(900)}`, reply: 'r'.repeat(900), at: '2026-12-15T01:30:00Z' }));
  const text = formatMemory({ rules: [], facts: [], recent, recalled: [] });
  expect(text).toContain('talk 12 ');
  expect(text).not.toContain('talk 1 ');
  expect(text.length).toBeLessThan(6000);
});
