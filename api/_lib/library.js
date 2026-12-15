// The store that a scheduled Claude task fills from Tyler's files (table public.atlas_library).
// The address is not a secret; reading the table needs the secret key, which lives only in the server environment.
const DEFAULT_URL = 'https://wubgyuxmcettzeirirlu.supabase.co';
// Room for the calendar digest and the fitness digest together.
const MAX_LIBRARY_CHARS = 12000;
const FRESH_FOR_MS = 60_000;

let cache = { at: -Infinity, text: '' };

export function resetLibraryCache() {
  cache = { at: -Infinity, text: '' };
}

export function libraryKey(env = process.env) {
  return env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '';
}

/** Where his store lives. The address is not a secret. */
export function storeUrl(env = process.env) {
  return (env.SUPABASE_URL || DEFAULT_URL).replace(/\/+$/, '');
}

/** The synced records as one block of text for the prompt, clipped so it fits in every question. */
export function formatLibrary(rows) {
  const text = (Array.isArray(rows) ? rows : [])
    .filter((row) => typeof row?.content === 'string' && row.content.trim())
    .map((row) => `${row.title ?? 'Records'} (synced ${row.synced_at ?? 'at an unknown time'})\n${row.content.trim()}`)
    .join('\n\n');
  return text.length > MAX_LIBRARY_CHARS ? `${text.slice(0, MAX_LIBRARY_CHARS - 1)}…` : text;
}

/**
 * His synced records, or '' when no key is set or the store cannot be reached.
 * Atlas keeps answering either way; the store is asked at most once a minute.
 */
export async function loadLibrary(env = process.env, now = Date.now(), fetcher = fetch) {
  const key = libraryKey(env);
  if (!key) return '';
  if (now - cache.at < FRESH_FOR_MS) return cache.text;
  try {
    const base = (env.SUPABASE_URL || DEFAULT_URL).replace(/\/+$/, '');
    const response = await fetcher(`${base}/rest/v1/atlas_library?select=title,content,synced_at&order=source`, {
      headers: { apikey: key, authorization: `Bearer ${key}` },
    });
    if (!response.ok) return cache.text;
    cache = { at: now, text: formatLibrary(await response.json()) };
  } catch {
    // Unreachable store: answer without the records rather than fail the turn.
  }
  return cache.text;
}

/** Adds one entry to the outbox that the scheduled task empties into his sheet. */
export async function queueLog(text, env = process.env, fetcher = fetch) {
  const key = libraryKey(env);
  if (!key) return { ok: false, status: 500, error: 'SUPABASE_SECRET_KEY is not set' };
  try {
    const base = (env.SUPABASE_URL || DEFAULT_URL).replace(/\/+$/, '');
    const response = await fetcher(`${base}/rest/v1/atlas_outbox`, {
      method: 'POST',
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', prefer: 'return=minimal' },
      body: JSON.stringify({ kind: 'fitness-log', payload: text }),
    });
    if (response.ok) return { ok: true };
    return { ok: false, status: 502, error: `Log store: request failed (${response.status})` };
  } catch {
    return { ok: false, status: 502, error: 'Log store: could not be reached' };
  }
}
