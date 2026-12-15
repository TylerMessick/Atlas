// The graphics he keeps on screen, saved in his own store (table public.atlas_state) so they follow
// him from laptop to phone. The page checks every saved graphic before drawing it; this only stores the list.
import { libraryKey, storeUrl } from './library.js';

// A few more than the page will ever keep, so a newer page is not refused by an older server.
const MAX_CARDS = 8;
const MAX_BOARD_CHARS = 120_000;

const headers = (key) => ({ apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' });

/** {ok, cards, updatedAt}; cards is null when nothing has been saved yet. */
export async function readBoard(env = process.env, fetcher = fetch) {
  const key = libraryKey(env);
  try {
    const response = await fetcher(`${storeUrl(env)}/rest/v1/atlas_state?key=eq.board&select=value,updated_at`, { headers: headers(key) });
    if (!response.ok) return { ok: false, status: 502, error: `Board store: request failed (${response.status})` };
    const found = (await response.json())?.[0];
    return { ok: true, cards: Array.isArray(found?.value) ? found.value : null, updatedAt: found?.updated_at ?? null };
  } catch {
    return { ok: false, status: 502, error: 'Board store: could not be reached' };
  }
}

/** Replaces the saved list. Refuses anything that is not a short list of objects. */
export async function writeBoard(cards, env = process.env, fetcher = fetch) {
  const usable = Array.isArray(cards) && cards.length <= MAX_CARDS && cards.every((card) => card !== null && typeof card === 'object');
  if (!usable || JSON.stringify(cards).length > MAX_BOARD_CHARS) return { ok: false, status: 400, error: 'Not a board to save' };
  const key = libraryKey(env);
  try {
    const response = await fetcher(`${storeUrl(env)}/rest/v1/atlas_state?on_conflict=key`, {
      method: 'POST',
      headers: { ...headers(key), prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ key: 'board', value: cards, updated_at: new Date().toISOString() }),
    });
    return response.ok ? { ok: true } : { ok: false, status: 502, error: `Board store: request failed (${response.status})` };
  } catch {
    return { ok: false, status: 502, error: 'Board store: could not be reached' };
  }
}
