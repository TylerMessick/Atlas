// The store that a scheduled Claude task fills from Tyler's files (table public.atlas_library).
// Atlas's tables live in the TrainX Supabase project, all named atlas_ and kept apart from TrainX's own (moved from Outranked, Dec 17).
// The address is not a secret; reading the table needs the secret key, which lives only in the server environment.
const DEFAULT_URL = 'https://zrpoqvimoehwoanubjnd.supabase.co';
// Every record gets its own room, so a long one can never push another out: the calendar, the tracker digest,
// the food log, the activity log, the body log (sleep, health, lifts, weight) and the training days.
const MAX_RECORD_CHARS = 9000;
const MAX_LIBRARY_CHARS = 48000;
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
    .map((row) => {
      const content = row.content.trim();
      const clipped = content.length > MAX_RECORD_CHARS ? `${content.slice(0, MAX_RECORD_CHARS - 1)}…` : content;
      return `${row.title ?? 'Records'} (synced ${row.synced_at ?? 'at an unknown time'})\n${clipped}`;
    })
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

const MAX_KINDS = 20;
const MAX_DAYS_A_KIND = 800;

const realDay = (day) => {
  const at = new Date(`${day}T12:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day;
};

/**
 * The days he trained, by kind, read from the list the scheduled task writes
 * (source "training-days"): one line a kind, "Run: 2026-12-11, 2026-12-05".
 * A tracker on his screen fills itself from these, so it is read strictly:
 * a plain name before the colon, and only dates that are real days.
 */
export function parseDays(content) {
  const days = {};
  for (const line of String(content ?? '').split('\n')) {
    const colon = line.indexOf(':');
    if (colon < 1 || Object.keys(days).length >= MAX_KINDS) continue;
    const kind = line.slice(0, colon).trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9 ]{0,29}$/.test(kind)) continue;
    const found = [...new Set((line.slice(colon + 1).match(/\d{4}-\d{2}-\d{2}/g) ?? []).filter(realDay))].sort();
    if (found.length) days[kind] = found.slice(-MAX_DAYS_A_KIND);
  }
  return days;
}

/** {days, syncedAt} for the page. Empty when there is no key, no list yet, or the store cannot be reached. */
export async function loadDays(env = process.env, fetcher = fetch) {
  const none = { days: {}, syncedAt: null };
  const key = libraryKey(env);
  if (!key) return none;
  try {
    const response = await fetcher(`${storeUrl(env)}/rest/v1/atlas_library?source=eq.training-days&select=content,synced_at`, {
      headers: { apikey: key, authorization: `Bearer ${key}` },
    });
    if (!response.ok) return none;
    const row = (await response.json())?.[0];
    return row ? { days: parseDays(row.content), syncedAt: row.synced_at ?? null } : none;
  } catch {
    return none;
  }
}
