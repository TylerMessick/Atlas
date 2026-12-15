import { useEffect, useRef, useState, type FormEvent } from 'react';

export interface ChatLine {
  id: number;
  who: 'you' | 'atlas';
  text: string;
}

/** A small typed conversation in the corner: Atlas answers in text here and says nothing out loud. */
export function Chat({
  open,
  lines,
  waiting,
  onToggle,
  onSend,
}: {
  open: boolean;
  lines: ChatLine[];
  waiting: boolean;
  onToggle(): void;
  onSend(text: string): void;
}) {
  const [draft, setDraft] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [lines, waiting, open]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  if (!open) {
    return (
      <button type="button" className="chat-tab" onClick={onToggle}>
        Type
      </button>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim() || waiting) return;
    onSend(draft);
    setDraft('');
  };

  return (
    <section className="chat" aria-label="Type to Atlas">
      <header>
        <h2>Type to Atlas</h2>
        <button type="button" onClick={onToggle}>
          Close
        </button>
      </header>
      <ol ref={list} aria-live="polite">
        {lines.length === 0 && <li className="empty">Atlas answers here in text and stays quiet.</li>}
        {lines.map((line) => (
          <li key={line.id} className={line.who}>
            {line.text}
          </li>
        ))}
        {waiting && <li className="atlas waiting">Thinking</li>}
      </ol>
      <form onSubmit={submit}>
        <input ref={input} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask or tell Atlas something" aria-label="Message" />
        <button type="submit" disabled={waiting || !draft.trim()}>
          Send
        </button>
      </form>
    </section>
  );
}
