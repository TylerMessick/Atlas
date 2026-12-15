import { beforeEach, expect, test, vi } from 'vitest';
import { formatLibrary, loadLibrary, resetLibraryCache } from './library.js';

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
  const text = formatLibrary([{ title: 'Big', content: 'x'.repeat(30000), synced_at: '2026-12-15T18:00:00Z' }]);
  expect(text.length).toBeLessThanOrEqual(12000);
  expect(text.length).toBeGreaterThan(8000);
});
