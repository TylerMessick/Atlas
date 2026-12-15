// Atlas's memory, kept in Tyler's own private store beside his synced records:
//   atlas_memory  the rules he set and the things he asked it to remember
//   atlas_talks   every exchange, with a word index so older ones can be found again
// Nothing here is readable without the store's secret key, which lives only in the server environment.
import { libraryKey, storeUrl } from './library.js';
import { safeZone } from './prompt.js';

const MAX_NOTE_CHARS = 400;
const MAX_SAID_CHARS = 4000;
const MAX_REPLY_CHARS = 6000;
// What one turn's prompt may carry.
const RULES_SENT = 200;
const FACTS_SENT = 150;
const NOTES_READ = 1000;
const RECENT_TALKS = 12;
const RECALLED_TALKS = 5;
const MAX_RECENT_CHARS = 4500;
const MAX_RECALLED_CHARS = 2500;
const SAID_SHOWN = 300;
const REPLY_SHOWN = 400;
// Looking through older talks must never be the reason an answer is slow.
const RECALL_WAIT_MS = 900;
const RECENT_FRESH_MS = 5_000;
// Short, so a note saved or dropped from the Memory view reaches the next answer quickly.
const NOTES_FRESH_MS = 5_000;

const NOTHING = () => ({ rules: [], facts: [], recent: [], recalled: [] });
const NO_KEY = { ok: false, status: 500, error: 'SUPABASE_SECRET_KEY is not set' };

let notesCache = { at: -Infinity, value: null };

export function resetMemoryCache() {
  notesCache = { at: -Infinity, value: null };
  recentCache = { at: -Infinity, list: [] };
}

/** {kind, text} for a rule or a thing to remember, or null. */
export function cleanNote(raw) {
  const kind = raw?.kind;
  if (kind !== 'rule' && kind !== 'fact') return null;
  if (typeof raw.text !== 'string') return null;
  const text = raw.text.replace(/\s+/g, ' ').trim();
  return text && text.length <= MAX_NOTE_CHARS ? { kind, text } : null;
}

/** One exchange worth keeping, or null. A tap on the screen is not something he said. */
export function cleanTalk(raw) {
  if (typeof raw?.said !== 'string') return null;
  const said = raw.said.trim().slice(0, MAX_SAID_CHARS);
  if (!said || said.startsWith('(screen)')) return null;
  const reply = typeof raw.reply === 'string' ? raw.reply.trim().slice(0, MAX_REPLY_CHARS) : '';
  return { said, reply };
}

/** When this visit began, as the page reports it. Talks before then are "earlier"; later ones are already in the conversation. */
export function cleanSince(raw, now = new Date()) {
  const at = typeof raw === 'string' ? new Date(raw) : null;
  if (!at || Number.isNaN(at.getTime()) || at.getTime() > now.getTime() + 60_000) return now.toISOString();
  return at.toISOString();
}

const COMMON = new Set(
  'what when where which while with have about from your they them then than were will would could should there their been does into some just like want need tell show know make much many more most also please atlas that this those these today tomorrow yesterday tonight thing things going really okay yeah'.split(' '),
);

/** The words in what he said that are worth looking for in older talks, joined the way the store's search reads "any of these". */
export function recallTerms(text) {
  const words = String(text ?? '')
    .toLowerCase()
    .match(/[a-z0-9]+/g);
  const kept = [...new Set((words ?? []).filter((word) => word.length >= 4 && !COMMON.has(word)))];
  return kept.slice(0, 8).join(' or ');
}

function request(env, path, init = {}) {
  const key = libraryKey(env);
  return [`${storeUrl(env)}/rest/v1/${path}`, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', ...init.headers } }];
}

/** A change to the store that either worked or says why not. */
async function change(env, fetcher, path, init) {
  if (!libraryKey(env)) return { ...NO_KEY };
  try {
    const response = await fetcher(...request(env, path, init));
    if (response.ok) return { ok: true, response };
    return { ok: false, status: 502, error: `Memory store: request failed (${response.status})` };
  } catch {
    return { ok: false, status: 502, error: 'Memory store: could not be reached' };
  }
}

/** Rows from the store, or [] when it cannot be read. Reading never throws. */
async function rows(env, fetcher, path, init) {
  try {
    const response = await fetcher(...request(env, path, init));
    if (!response.ok) return { ok: false, list: [], response };
    const data = await response.json();
    return { ok: true, list: Array.isArray(data) ? data : [], response };
  } catch {
    return { ok: false, list: [] };
  }
}

const asTalk = (row) => ({ id: row.id, said: String(row.said), reply: String(row.reply ?? ''), at: String(row.at ?? '') });
const isTalk = (row) => Number.isInteger(row?.id) && typeof row.said === 'string';

/** His rules and the things he asked Atlas to remember, in the order he gave them. */
export async function listNotes(env = process.env, fetcher = fetch) {
  const found = { rules: [], facts: [] };
  if (!libraryKey(env)) return found;
  const { list } = await rows(env, fetcher, `atlas_memory?select=id,kind,body&order=id.desc&limit=${NOTES_READ}`);
  for (const row of [...list].reverse()) {
    if (!Number.isInteger(row?.id) || typeof row.body !== 'string') continue;
    if (row.kind === 'rule') found.rules.push({ id: row.id, text: row.body });
    else if (row.kind === 'fact') found.facts.push({ id: row.id, text: row.body });
  }
  return found;
}

export async function addNote(note, env = process.env, fetcher = fetch) {
  const done = await change(env, fetcher, 'atlas_memory', {
    method: 'POST',
    headers: { prefer: 'return=representation' },
    body: JSON.stringify({ kind: note.kind, body: note.text }),
  });
  if (!done.ok) return done;
  notesCache = { at: -Infinity, value: null };
  const saved = await done.response.json().catch(() => null);
  return { ok: true, id: Array.isArray(saved) && Number.isInteger(saved[0]?.id) ? saved[0].id : null };
}

const rowId = (id) => (/^\d{1,15}$/.test(String(id)) && Number(id) > 0 ? Number(id) : null);

async function remove(table, id, env, fetcher) {
  const which = rowId(id);
  if (which === null) return { ok: false, status: 400, error: 'Nothing saved under that number' };
  const done = await change(env, fetcher, `${table}?id=eq.${which}`, { method: 'DELETE' });
  return done.ok ? { ok: true } : done;
}

export async function removeNote(id, env = process.env, fetcher = fetch) {
  const done = await remove('atlas_memory', id, env, fetcher);
  if (done.ok) notesCache = { at: -Infinity, value: null };
  return done;
}

export function forgetTalk(id, env = process.env, fetcher = fetch) {
  recentCache = { at: -Infinity, list: [] };
  return remove('atlas_talks', id, env, fetcher);
}

/** Forgets every saved talk. His rules and the things to remember are untouched. */
export async function forgetTalks(env = process.env, fetcher = fetch) {
  recentCache = { at: -Infinity, list: [] };
  // The store refuses a delete that does not say which rows; every row has an id above zero.
  const done = await change(env, fetcher, 'atlas_talks?id=gt.0', { method: 'DELETE' });
  return done.ok ? { ok: true } : done;
}

export async function saveTalk(talk, env = process.env, fetcher = fetch) {
  recentCache = { at: -Infinity, list: [] };
  const done = await change(env, fetcher, 'atlas_talks', {
    method: 'POST',
    headers: { prefer: 'return=minimal' },
    body: JSON.stringify({ said: talk.said, reply: talk.reply }),
  });
  return done.ok ? { ok: true } : done;
}

/** The latest talks, newest first, and how many are saved in all. For the Memory view. */
export async function listTalks(limit = 30, env = process.env, fetcher = fetch) {
  if (!libraryKey(env)) return { count: 0, latest: [] };
  const { list, response } = await rows(env, fetcher, `atlas_talks?select=id,said,reply,at&order=at.desc&limit=${limit}`, { headers: { prefer: 'count=exact' } });
  const latest = list.filter(isTalk).map(asTalk);
  const total = Number(/\/(\d+)$/.exec(response?.headers.get('content-range') ?? '')?.[1]);
  return { count: Number.isFinite(total) && total > 0 ? total : latest.length, latest };
}

async function notesForBrain(env, fetcher, now) {
  if (notesCache.value && now - notesCache.at < NOTES_FRESH_MS) return notesCache.value;
  // Newest first from the store, so the latest notes are never the ones left out; then back into the order he gave them.
  const { ok, list } = await rows(env, fetcher, `atlas_memory?select=id,kind,body&order=id.desc&limit=${NOTES_READ}`);
  const value = { rules: [], facts: [] };
  for (const row of [...list].reverse()) {
    if (!Number.isInteger(row?.id) || typeof row.body !== 'string') continue;
    if (row.kind === 'rule') value.rules.push({ id: row.id, text: row.body });
    else if (row.kind === 'fact') value.facts.push({ id: row.id, text: row.body });
  }
  value.rules = value.rules.slice(-RULES_SENT);
  value.facts = value.facts.slice(-FACTS_SENT);
  if (ok) notesCache = { at: now, value };
  return value;
}

/**
 * The latest saved talks, oldest first, leaving out the ones already in the conversation being answered.
 * Going by what is in the conversation rather than when the page opened means nothing falls between the two:
 * a talk that has slid out of the recent messages comes back here, and so do talks from his other devices.
 */
let recentCache = { at: -Infinity, list: [] };
async function latestTalks(present, env, fetcher, now) {
  let list = recentCache.list;
  if (now - recentCache.at >= RECENT_FRESH_MS) {
    const read = await rows(env, fetcher, `atlas_talks?select=id,said,reply,at&order=at.desc&limit=${RECENT_TALKS + 20}`);
    if (read.ok) {
      list = read.list.filter(isTalk).map(asTalk);
      recentCache = { at: now, list };
    }
  }
  return list.filter((talk) => !present.has(normal(talk.said))).slice(0, RECENT_TALKS).reverse();
}

const normal = (text) => String(text).toLowerCase().replace(/\s+/g, ' ').trim();

async function recalledBefore(since, question, env, fetcher, wait) {
  const q = recallTerms(question);
  if (!q) return [];
  const search = rows(env, fetcher, 'rpc/atlas_recall', { method: 'POST', body: JSON.stringify({ q, before: since, n: RECALLED_TALKS }) }).then(({ list }) => list.filter(isTalk).map(asTalk));
  let timer;
  const giveUp = new Promise((resolve) => {
    timer = setTimeout(() => resolve([]), wait);
  });
  try {
    return await Promise.race([search, giveUp]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * What Atlas remembers for one turn: his notes, the last talks before this
 * visit, and older talks that share words with what he just said. Empty when
 * there is no key or the store cannot be reached; a turn is never failed or
 * held up for the sake of memory.
 */
export async function loadMemory({ since, question, said = [] }, env = process.env, fetcher = fetch, wait = RECALL_WAIT_MS, now = Date.now()) {
  if (!libraryKey(env)) return NOTHING();
  try {
    const present = new Set(said.map(normal));
    const [notes, recent, recalled] = await Promise.all([notesForBrain(env, fetcher, now), latestTalks(present, env, fetcher, now), recalledBefore(since, question, env, fetcher, wait)]);
    const seen = new Set(recent.map((talk) => talk.id));
    return { rules: notes.rules, facts: notes.facts, recent, recalled: recalled.filter((talk) => !seen.has(talk.id) && !present.has(normal(talk.said))) };
  } catch {
    return NOTHING();
  }
}

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

function talkLines(talks, zone, budget) {
  const stamp = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const lines = [];
  let used = 0;
  // Newest first while counting, so when room runs out it is the oldest that are left off.
  for (const talk of [...talks].reverse()) {
    const at = new Date(talk.at);
    const when = Number.isNaN(at.getTime()) ? 'Earlier' : stamp.format(at).replace(/ /g, ' ');
    const line = `${when}. He said: ${clip(talk.said.replace(/\s+/g, ' '), SAID_SHOWN)} You said: ${clip(talk.reply.replace(/\s+/g, ' '), REPLY_SHOWN) || '(nothing)'}`;
    if (used + line.length > budget) break;
    used += line.length + 1;
    lines.unshift(line);
  }
  return lines;
}

/** Memory as the brain reads it: numbered notes it can drop by number, then talks with when they happened. '' when there is nothing. */
export function formatMemory(memory, zone) {
  const place = safeZone(zone);
  const parts = [];
  if (memory.rules.length) parts.push(`His rules for you:\n${memory.rules.map((note) => `[${note.id}] ${note.text}`).join('\n')}`);
  if (memory.facts.length) parts.push(`Things he asked you to remember:\n${memory.facts.map((note) => `[${note.id}] ${note.text}`).join('\n')}`);
  const recent = talkLines(memory.recent, place, MAX_RECENT_CHARS);
  if (recent.length) parts.push(`Your latest talks with him that are not in this conversation, oldest first:\n${recent.join('\n')}`);
  const recalled = talkLines(memory.recalled, place, MAX_RECALLED_CHARS);
  if (recalled.length) parts.push(`Earlier talks that share words with what he just said:\n${recalled.join('\n')}`);
  return parts.join('\n\n');
}
