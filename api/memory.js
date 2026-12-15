import { checkPasscode } from './_lib/auth.js';
import { readBoard, writeBoard } from './_lib/board.js';
import { json, readJson } from './_lib/http.js';
import { libraryKey, loadDays } from './_lib/library.js';
import { addNote, cleanNote, cleanTalk, forgetTalk, forgetTalks, listNotes, listTalks, removeNote, saveTalk } from './_lib/memory.js';

/**
 * Everything Atlas keeps in his store, for the Memory view and for the page to save into.
 * It is one endpoint because the hosting plan caps how many separate functions a deployment may have.
 *   GET ?days=1              -> {days, syncedAt}: the days he trained, by kind, for trackers to fill from
 *   GET ?board=1             -> {cards, updatedAt}: the graphics he keeps on screen
 *   PUT ?board=1 {cards}     -> replaces them
 *   GET                      -> {rules, facts, talks: {count, latest}}
 *   POST {kind, text}        -> saves a rule ("rule") or a thing to remember ("fact")
 *   POST {talk: {said, reply}} -> saves one exchange
 *   DELETE ?id=N | ?talk=N | ?talks=all -> forgets one note, one talk, or every talk
 */
export default {
  async fetch(request) {
    const denied = checkPasscode(request);
    if (denied) return denied;
    if (!libraryKey()) return json(500, { error: 'SUPABASE_SECRET_KEY is not set' });

    if (new URL(request.url).searchParams.has('days')) {
      return request.method === 'GET' ? json(200, await loadDays()) : json(405, { error: 'Use GET' });
    }

    if (new URL(request.url).searchParams.has('board')) {
      if (request.method === 'GET') {
        const board = await readBoard();
        return board.ok ? json(200, { cards: board.cards, updatedAt: board.updatedAt }) : json(board.status, { error: board.error });
      }
      if (request.method === 'PUT') {
        const saved = await writeBoard((await readJson(request))?.cards);
        return saved.ok ? json(200, { saved: true }) : json(saved.status, { error: saved.error });
      }
      return json(405, { error: 'Use GET or PUT' });
    }

    if (request.method === 'GET') {
      const [notes, talks] = await Promise.all([listNotes(), listTalks()]);
      return json(200, { ...notes, talks });
    }

    if (request.method === 'POST') {
      const body = await readJson(request);
      if (body?.talk !== undefined) {
        const talk = cleanTalk(body.talk);
        if (!talk) return json(400, { error: 'Not an exchange to save' });
        const saved = await saveTalk(talk);
        return saved.ok ? json(200, { saved: true }) : json(saved.status, { error: saved.error });
      }
      const note = cleanNote(body);
      if (!note) return json(400, { error: 'Give a rule or a thing to remember, in 400 characters or fewer' });
      const saved = await addNote(note);
      return saved.ok ? json(200, { saved: true, id: saved.id }) : json(saved.status, { error: saved.error });
    }

    if (request.method === 'DELETE') {
      const params = new URL(request.url).searchParams;
      let done;
      if (params.has('id')) done = await removeNote(params.get('id'));
      else if (params.has('talk')) done = await forgetTalk(params.get('talk'));
      else if (params.get('talks') === 'all') done = await forgetTalks();
      else return json(400, { error: 'Say what to forget' });
      return done.ok ? json(200, { forgotten: true }) : json(done.status, { error: done.error });
    }

    return json(405, { error: 'Use GET, POST or DELETE' });
  },
};
