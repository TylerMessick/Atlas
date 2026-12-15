// Memory that does not depend on the page. The brain marks what to keep with
// <remember>{"kind":"fact","text":"..."}</remember> and what to drop with
// <forget>{"id":12}</forget>; the server saves those itself as the reply ends,
// so a closed tab or a dropped request can no longer lose them. When he plainly
// asks Atlas to remember something and the reply carries no tag, his own words
// are saved instead, so "remember that..." always sticks.
import { addNote, cleanNote, cleanTalk, listNotes, removeNote, saveTalk } from './memory.js';

const MAX_WATCHED = 60_000;

const LEAD = /^\s*(?:(?:hey|ok|okay|yo)[,\s]+)?(?:atlas[,\s]+)?(?:(?:can|could|will|would)\s+you\s+)?(?:please\s+)?/i;
const FACT = /^(?:remember|don'?t forget|do not forget|make a note(?: that)?|keep in mind|memorize)\b(?:\s+(?:that|this|for me|this for me|that for me))*[\s,:]*/i;
// A standing instruction: "from now on ..." or "always/never" followed by something for Atlas to do.
const RULE = /^(?:from now on|going forward|for future reference|(?:always|never)\s+(?!mind\b)[a-z]+)/i;
const ASKING = /\?\s*$|^(?:what|when|where|who|why|how|which|if|whether|do|did|does|is|are|can)\b/i;
// Errands are things to do, not things to keep: "remember to call mom" is a reminder he wants, which memory cannot give.
const ERRAND = /^to\s+(?:call|text|email|buy|get|pick|book|pay|send|bring|grab|take|finish|submit|do)\b/i;

/**
 * What he asked to be kept, in his own words, when the message is plainly an ask to remember: {kind, text} or null.
 * "remember that my 5K PR is 19:58" is a fact; "from now on call me Tyler" is a rule. Anything else is null.
 */
export function explicitAsk(said) {
  if (typeof said !== 'string') return null;
  const body = said.replace(LEAD, '').trim();
  if (!body || /\?\s*$/.test(body)) return null;
  const fact = FACT.exec(body);
  if (fact) {
    let text = body.slice(fact[0].length).replace(/[\s.!?]+$/, '').trim();
    if (text.split(/\s+/).length < 2 || ASKING.test(text) || ERRAND.test(text)) return null;
    // "remember to always..." is an instruction for how to act, not a fact about him.
    const told = /^to\s+/i.test(text);
    if (told) text = text.replace(/^to\s+/i, '');
    return cleanNote({ kind: told || RULE.test(text) ? 'rule' : 'fact', text: sentence(text) });
  }
  if (RULE.test(body) && body.split(/\s+/).length >= 4) {
    return cleanNote({ kind: 'rule', text: sentence(body.replace(/[\s.!]+$/, '')) });
  }
  return null;
}

const sentence = (text) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;

/** The remember and forget blocks in a finished reply, in order. */
export function memoryTags(reply) {
  const found = [];
  for (const match of String(reply ?? '').matchAll(/<(remember|forget)>([\s\S]*?)<\/\1>/g)) {
    let body;
    try {
      body = JSON.parse(match[2].trim().replace(/^```(?:json)?/i, '').replace(/```$/, ''));
    } catch {
      continue;
    }
    if (match[1] === 'remember') {
      const note = cleanNote(body);
      if (note) found.push({ tag: 'remember', note });
    } else if (body && /^\d{1,15}$/.test(String(body.id))) {
      found.push({ tag: 'forget', id: Number(body.id) });
    }
  }
  return found;
}

const same = (a, b) => a.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === b.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Saves what a finished reply asked to keep or drop, and his own plain ask when the reply skipped it.
 * Never throws: memory must not fail a turn. Returns what was done, for the server log.
 */
export async function keepFromReply(reply, said, env = process.env, fetcher = fetch) {
  const done = { saved: 0, dropped: 0, fallback: false, failed: 0 };
  try {
    const tags = memoryTags(reply);
    const asked = tags.some((t) => t.tag === 'remember') ? null : explicitAsk(said);
    const notes = [...tags];
    if (asked) {
      notes.push({ tag: 'remember', note: asked });
      done.fallback = true;
    }
    if (!notes.length) return done;
    const existing = await listNotes(env, fetcher);
    const have = [...existing.rules, ...existing.facts].map((n) => n.text);
    for (const item of notes) {
      if (item.tag === 'forget') {
        const result = await removeNote(item.id, env, fetcher);
        if (result.ok) done.dropped += 1;
        else done.failed += 1;
        continue;
      }
      if (have.some((text) => same(text, item.note.text))) continue;
      const result = await addNote(item.note, env, fetcher);
      if (result.ok) {
        done.saved += 1;
        have.push(item.note.text);
      } else done.failed += 1;
    }
  } catch {
    done.failed += 1;
  }
  return done;
}

/** The words he heard, without the blocks: what a saved talk keeps as Atlas's reply. */
export function spokenPart(reply) {
  return String(reply ?? '')
    .replace(/<(visual|log|music|remember|forget)>[\s\S]*?<\/\1>/g, '')
    .replace(/<deeper\/>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Passes the reply through untouched, then, as it ends, saves the talk and its memory changes.
 * This runs even when he cuts the reply off, so what was said up to then is still kept.
 */
export async function* keeping(pieces, said, enabled, report, keep = keepFromReply, saveExchange = saveTalk) {
  let reply = '';
  try {
    for await (const piece of pieces) {
      if (reply.length < MAX_WATCHED) reply += piece;
      yield piece;
    }
  } finally {
    if (enabled) {
      const done = await keep(reply, said);
      const spoken = spokenPart(reply);
      if (spoken && typeof said === 'string' && !said.startsWith('(screen)')) {
        const talk = cleanTalk({ said, reply: spoken });
        const saved = talk ? await saveExchange(talk).catch(() => ({ ok: false })) : { ok: false };
        done.talk = saved.ok ? 'saved' : 'failed';
      }
      report(done);
    }
  }
}
