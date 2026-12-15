import { beforeEach, expect, test, vi } from 'vitest';
import { formatLibrary, loadDays, loadLibrary, parseDays, resetLibraryCache } from './library.js';

beforeEach(() => resetLibraryCache());

const rows = [{ title: 'Tyler Fitness Tracker', content: 'Bench 185 x 5', synced_at: '2026-12-15T18:00:00Z' }];

test('has nothing to add when no key is set, and calls nobody', async () => {
  const fetcher = vi.fn();
  expect(await loadLibrary({}, 0, fetcher)).toBe('');
  expect(fetcher).not.toHaveBeenCalled();
});

test('reads the synced records with the secret key', async () => {
  const fetcher = vi.fn(async () => Response.json(rows));
  const text = await loadLibrary({ SUPABASE_URL: 'https://x.supabase.co/', SUPABASE_SECRET_KEY: 's' }, 0, fetcher);
  expect(text).toContain('Tyler Fitness Tracker');
  expect(text).toContain('Bench 185 x 5');
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toBe('https://x.supabase.co/rest/v1/atlas_library?select=title,content,synced_at&order=source');
  expect(init.headers.apikey).toBe('s');
});

test('asks the store at most once a minute', async () => {
  const fetcher = vi.fn(async () => Response.json(rows));
  const env = { SUPABASE_SECRET_KEY: 's' };
  await loadLibrary(env, 1000, fetcher);
  await loadLibrary(env, 30_000, fetcher);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await loadLibrary(env, 70_000, fetcher);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test('carries on without the records when the store cannot be reached', async () => {
  const fetcher = vi.fn(async () => {
    throw new Error('down');
  });
  expect(await loadLibrary({ SUPABASE_SECRET_KEY: 's' }, 0, fetcher)).toBe('');
});

test('keeps the records short enough to sit in every question', () => {
  const text = formatLibrary([{ title: 'Big', content: 'x'.repeat(40000), synced_at: '2026-12-15T18:00:00Z' }, { title: 'Small', content: 'sleep 7 h', synced_at: '2026-12-15T18:00:00Z' }]);
  expect(text.length).toBeLessThanOrEqual(48000);
  expect(text.length).toBeLessThan(9200);
  // One long record never pushes the next one out.
  expect(text).toContain('sleep 7 h');
});

test('reads the days he trained, by kind, from the synced list', () => {
  const text = 'Run: 2026-12-11, 2026-12-05, 2026-11-30, 2026-12-05\nLifting: 2026-12-02\n  Any training : 2026-12-11 and 2026-12-02\nNotes: nothing dated here\nBroken: 2026-13-40, 2026-02-30\n';
  expect(parseDays(text)).toEqual({
    run: ['2026-11-30', '2026-12-05', '2026-12-11'],
    lifting: ['2026-12-02'],
    'any training': ['2026-12-02', '2026-12-11'],
  });
  expect(parseDays('')).toEqual({});
  expect(parseDays(undefined)).toEqual({});
});

test('fetches that list from his store, and has nothing without a key or a store', async () => {
  const fetcher = vi.fn(async () => Response.json([{ content: 'Run: 2026-11-14, 2026-11-17', synced_at: '2026-12-15T20:34:00Z' }]));
  expect(await loadDays({ SUPABASE_SECRET_KEY: 's', SUPABASE_URL: 'https://store.test' }, fetcher)).toEqual({ days: { run: ['2026-11-14', '2026-11-17'] }, syncedAt: '2026-12-15T20:34:00Z' });
  expect(String(fetcher.mock.calls[0][0])).toContain('atlas_library?source=eq.training-days');
  expect(await loadDays({}, fetcher)).toEqual({ days: {}, syncedAt: null });
  const down = vi.fn(async () => new Response('no', { status: 500 }));
  expect(await loadDays({ SUPABASE_SECRET_KEY: 's' }, down)).toEqual({ days: {}, syncedAt: null });
});
