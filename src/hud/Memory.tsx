import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from '../api';
import { Panel } from './charts';

interface Note {
  id: number;
  text: string;
}
interface Talk {
  id: number;
  said: string;
  reply: string;
  at: string;
}
interface Loaded {
  rules: Note[];
  facts: Note[];
  talks: { count: number; latest: Talk[] };
}

const EMPTY: Loaded = { rules: [], facts: [], talks: { count: 0, latest: [] } };
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const when = (at: string) => {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};

/**
 * What Atlas keeps: the rules he sets for it, the things he tells it to
 * remember, and every talk. He can add and remove the first two here or by
 * asking out loud, and can forget talks one at a time or all at once.
 */
export function Memory({ demo, available, refreshKey, onError }: { demo: boolean; available: boolean; refreshKey: number; onError(message: string): void }) {
  const [data, setData] = useState<Loaded | null>(demo ? EMPTY : null);
  const [sure, setSure] = useState(false);

  const load = useCallback(() => {
    if (demo || !available) return;
    apiFetch('/api/memory')
      .then((response) => response.json())
      .then((answer: Loaded) => setData({ rules: answer.rules ?? [], facts: answer.facts ?? [], talks: answer.talks ?? EMPTY.talks }))
      .catch((error) => onError(`Memory could not be read: ${messageOf(error)}`));
  }, [demo, available, onError]);

  useEffect(load, [load, refreshKey]);

  const add = (kind: 'rule' | 'fact', text: string) => {
    if (demo) {
      // The demo keeps notes on this page only, so the view can be tried without a server.
      setData((now) => {
        const all = now ?? EMPTY;
        const note = { id: Date.now(), text };
        return kind === 'rule' ? { ...all, rules: [...all.rules, note] } : { ...all, facts: [...all.facts, note] };
      });
      return;
    }
    apiFetch('/api/memory', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, text }) })
      .then(load)
      .catch((error) => onError(`Could not save that: ${messageOf(error)}`));
  };

  const forget = (query: string, local: (now: Loaded) => Loaded) => {
    if (demo) return setData((now) => local(now ?? EMPTY));
    apiFetch(`/api/memory?${query}`, { method: 'DELETE' })
      .then(load)
      .catch((error) => onError(`Could not forget that: ${messageOf(error)}`));
  };

  if (!demo && !available) {
    return (
      <Panel title="Memory" className="fit">
        <p className="hint">Memory lives in your own store. It turns on once SUPABASE_SECRET_KEY is set on the server.</p>
      </Panel>
    );
  }

  const shown = data ?? EMPTY;
  return (
    <>
      <Notes
        title="Rules"
        hint="How Atlas should act. It follows these every time. You can also say: new rule, and then the rule."
        placeholder="Keep answers to two sentences"
        notes={shown.rules}
        onAdd={(text) => add('rule', text)}
        onRemove={(id) => forget(`id=${id}`, (now) => ({ ...now, rules: now.rules.filter((note) => note.id !== id) }))}
      />
      <Notes
        title="Remember"
        hint="Things Atlas should know. You can also say: remember that, and then the thing."
        placeholder="My ACFT is on January 12"
        notes={shown.facts}
        onAdd={(text) => add('fact', text)}
        onRemove={(id) => forget(`id=${id}`, (now) => ({ ...now, facts: now.facts.filter((note) => note.id !== id) }))}
      />
      <Panel title="Talks" className="grow">
        <p className="kv between">
          <span>{demo ? 'The demo saves nothing' : data === null ? 'Reading' : `${shown.talks.count} saved`}</span>
          {shown.talks.count > 0 && (
            <button
              type="button"
              className={sure ? 'danger' : ''}
              onBlur={() => setSure(false)}
              onClick={() => {
                if (!sure) return setSure(true);
                setSure(false);
                forget('talks=all', (now) => ({ ...now, talks: EMPTY.talks }));
              }}
            >
              {sure ? 'Tap again to forget every talk' : 'Forget all'}
            </button>
          )}
        </p>
        <ol className="mem-talks" aria-label="Latest talks">
          {shown.talks.latest.map((talk) => (
            <li key={talk.id}>
              <p className="at">
                <time>{when(talk.at)}</time>
                <button type="button" aria-label="Forget this talk" onClick={() => forget(`talk=${talk.id}`, (now) => now)}>
                  Forget
                </button>
              </p>
              <p className="you">{talk.said}</p>
              {talk.reply && <p className="atlas">{talk.reply}</p>}
            </li>
          ))}
        </ol>
        {!demo && data !== null && shown.talks.count === 0 && <p className="hint">Every talk from now on is kept here and Atlas can pick up where you left off.</p>}
      </Panel>
    </>
  );
}

function Notes({ title, hint, placeholder, notes, onAdd, onRemove }: { title: string; hint: string; placeholder: string; notes: Note[]; onAdd(text: string): void; onRemove(id: number): void }) {
  const [text, setText] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    onAdd(clean);
    setText('');
  };
  return (
    <Panel title={title}>
      <ul className="mem-notes">
        {notes.map((note) => (
          <li key={note.id}>
            <span>{note.text}</span>
            <button type="button" aria-label={`Remove: ${note.text}`} onClick={() => onRemove(note.id)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      {notes.length === 0 && <p className="hint">{hint}</p>}
      <form className="mem-add" onSubmit={submit}>
        <input value={text} onChange={(event) => setText(event.target.value)} placeholder={placeholder} maxLength={400} aria-label={`Add to ${title.toLowerCase()}`} />
        <button type="submit" disabled={!text.trim()}>
          Add
        </button>
      </form>
    </Panel>
  );
}
