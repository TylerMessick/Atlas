import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Panel } from './charts';
import type { Card, Drawn } from './visual';

/** Tells Atlas about something he did on a card, in words it can answer. */
type Act = (text: string) => void;

const after = (i: number, base = 0.12): CSSProperties => ({ animationDelay: `${base + i * 0.08}s` });

/** One side of the dashboard: the graphics that have arrived there, then empty slots waiting for the next. */
export function Board({ cards, slots = 2, hint, onAct, lead }: { cards: Card[]; slots?: number; hint?: string; onAct?: Act; lead?: ReactNode }) {
  const empty = Math.max(0, slots - cards.length);
  return (
    <div className="col board">
      {lead}
      {cards.map((card) => (
        <Panel key={card.id} title={card.visual.title} className="card">
          <span className="card-scan" aria-hidden="true" />
          <Graphic visual={card.visual} onAct={onAct} />
        </Panel>
      ))}
      {Array.from({ length: empty }, (_, i) => (
        <div key={`slot-${i}`} className="slot">
          {hint && cards.length === 0 && i === 0 && <p>{hint}</p>}
        </div>
      ))}
    </div>
  );
}

function Graphic({ visual, onAct }: { visual: Drawn; onAct?: Act }) {
  switch (visual.type) {
    case 'timeline':
      return (
        <ol className="g-timeline">
          {visual.steps.map((step, i) => (
            <li key={i} style={after(i, 0.2)}>
              {step.time && <time>{step.time}</time>}
              <span>{step.label}</span>
            </li>
          ))}
        </ol>
      );
    case 'list':
      return <Checklist items={visual.items} />;
    case 'compare':
      return (
        <table className="g-compare">
          <thead>
            <tr>
              <td />
              {visual.columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visual.rows.map((row, i) => (
              <tr key={i} style={after(i)}>
                <th scope="row">{row.label}</th>
                {row.values.map((value, c) => (
                  <td key={c}>{value}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case 'proscons':
      return (
        <div className="g-sides">
          {(['pros', 'cons'] as const).map((side) => (
            <div key={side} className={side}>
              <h3>{side === 'pros' ? 'For' : 'Against'}</h3>
              <ul>
                {visual[side].map((item, i) => (
                  <li key={i} style={after(i)}>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      );
    case 'stats':
      return (
        <div className="g-stats">
          {visual.stats.map((stat, i) => (
            <div key={i} style={after(i)}>
              <b>{stat.value}</b>
              <span>{stat.label}</span>
            </div>
          ))}
        </div>
      );
    case 'bars': {
      const top = Math.max(...visual.bars.map((bar) => bar.value), 1);
      return (
        <div className="g-bars">
          {visual.bars.map((bar, i) => (
            <div className="row" key={i}>
              <span>{bar.label}</span>
              <span className="track">
                <span className="fill" style={{ width: `${(bar.value / top) * 100}%`, ...after(i) }} />
              </span>
              <span className="amount">
                {bar.value.toLocaleString()}
                {visual.unit ? ` ${visual.unit}` : ''}
              </span>
            </div>
          ))}
        </div>
      );
    }
    case 'progress': {
      const pct = Math.min(100, Math.round((visual.value / visual.target) * 100));
      return (
        <div className="g-progress">
          <p>
            <b>{visual.value.toLocaleString()}</b> of {visual.target.toLocaleString()}
            {visual.unit ? ` ${visual.unit}` : ''}
            <span>{pct}%</span>
          </p>
          <span className="track">
            <span className="fill" style={{ width: `${pct}%` }} />
          </span>
        </div>
      );
    }
    case 'note':
      return (
        <>
          <p className="g-note">{visual.body}</p>
          {visual.example && <p className="g-example">{visual.example}</p>}
        </>
      );
    case 'quiz':
      return <Quiz visual={visual} onAct={onAct} />;
    case 'choices':
      return <Choices visual={visual} onAct={onAct} />;
    case 'flashcards':
      return <Flashcards visual={visual} onAct={onAct} />;
    case 'timer':
      return <Timer visual={visual} onAct={onAct} />;
  }
}

/** A list he can tick off by tapping. Ticks live on the card only. */
function Checklist({ items }: { items: string[] }) {
  const [done, setDone] = useState<ReadonlySet<number>>(new Set());
  const toggle = (i: number) =>
    setDone((current) => {
      const next = new Set(current);
      if (!next.delete(i)) next.add(i);
      return next;
    });
  return (
    <ul className="g-list">
      {items.map((item, i) => (
        <li key={i} style={after(i)}>
          <button type="button" className={done.has(i) ? 'done' : ''} aria-pressed={done.has(i)} onClick={() => toggle(i)}>
            <i aria-hidden="true" />
            <span>{item}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * A set of questions answered by tapping. A right answer moves on by itself; a
 * wrong one shows the answer and waits. Atlas hears the score when the set ends.
 */
function Quiz({ visual, onAct }: { visual: Extract<Drawn, { type: 'quiz' }>; onAct?: Act }) {
  const total = visual.questions.length;
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [missed, setMissed] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const current = visual.questions[index];
  const advance = (misses: string[]) => {
    if (index + 1 < total) {
      setIndex(index + 1);
      setPicked(null);
      return;
    }
    setDone(true);
    const tail = misses.length ? ` Missed: ${misses.join('; ')}.` : '';
    onAct?.(`(screen) Quiz "${visual.title}" finished: ${total - misses.length} of ${total} right.${tail}`);
  };
  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    if (i === current.answer) timer.current = window.setTimeout(() => advance(missed), 850);
    else setMissed((all) => [...all, current.question]);
  };

  if (done) {
    return (
      <div className="g-quiz">
        <p className="score">
          <b>{total - missed.length}</b> of {total} right
        </p>
      </div>
    );
  }
  const wrong = picked !== null && picked !== current.answer;
  return (
    <div className="g-quiz" key={index}>
      {total > 1 && (
        <p className="count">
          Question {index + 1} of {total}
        </p>
      )}
      <p>{current.question}</p>
      <div className="options">
        {current.options.map((option, i) => {
          const shown = picked !== null && (i === current.answer ? 'right' : i === picked ? 'wrong' : '');
          return (
            <button key={i} type="button" className={shown || ''} style={after(i)} disabled={picked !== null} onClick={() => pick(i)}>
              {option}
            </button>
          );
        })}
      </div>
      {wrong && (
        <>
          <p className="why">{current.why ?? 'Not that one.'}</p>
          <button type="button" className="next" onClick={() => advance(missed)}>
            {index + 1 < total ? 'Next' : 'Finish'}
          </button>
        </>
      )}
    </div>
  );
}

/** A decision Atlas needs from him: one tap answers it. */
function Choices({ visual, onAct }: { visual: Extract<Drawn, { type: 'choices' }>; onAct?: Act }) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <div className="g-quiz">
      {visual.prompt && <p>{visual.prompt}</p>}
      <div className="options">
        {visual.options.map((option, i) => (
          <button
            key={i}
            type="button"
            className={picked === i ? 'right' : ''}
            style={after(i)}
            disabled={picked !== null}
            onClick={() => {
              setPicked(i);
              onAct?.(`(screen) On "${visual.title}" he picked: ${option}`);
            }}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A deck he flips through: tap the card to turn it over. */
function Flashcards({ visual, onAct }: { visual: Extract<Drawn, { type: 'flashcards' }>; onAct?: Act }) {
  const total = visual.cards.length;
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [done, setDone] = useState(false);
  const next = () => {
    if (index + 1 < total) {
      setIndex(index + 1);
      setFlipped(false);
      return;
    }
    setDone(true);
    onAct?.(`(screen) He went through all ${total} flashcards in "${visual.title}".`);
  };
  if (done) {
    return (
      <div className="g-quiz">
        <p className="score">
          <b>{total}</b> cards done
        </p>
      </div>
    );
  }
  const card = visual.cards[index];
  return (
    <div className="g-flash">
      <p className="count">
        Card {index + 1} of {total}
      </p>
      <button type="button" className={`face ${flipped ? 'back' : ''}`} key={`${index}-${flipped}`} onClick={() => setFlipped(!flipped)}>
        {flipped ? card.back : card.front}
      </button>
      <button type="button" className="next" onClick={next}>
        {index + 1 < total ? 'Next' : 'Finish'}
      </button>
    </div>
  );
}

/** A countdown that starts at once. Atlas is told when it runs out. */
function Timer({ visual, onAct }: { visual: Extract<Drawn, { type: 'timer' }>; onAct?: Act }) {
  const total = Math.round(visual.minutes * 60);
  const [left, setLeft] = useState(total);
  const [running, setRunning] = useState(true);
  const leftRef = useRef(left);
  leftRef.current = left;
  const told = useRef(false);

  useEffect(() => {
    if (!running) return;
    const endAt = Date.now() + leftRef.current * 1000;
    const id = window.setInterval(() => {
      const now = Math.max(0, Math.round((endAt - Date.now()) / 1000));
      setLeft(now);
      if (now > 0) return;
      window.clearInterval(id);
      setRunning(false);
      if (!told.current) {
        told.current = true;
        onAct?.(`(screen) The timer "${visual.title}" finished.`);
      }
    }, 250);
    return () => window.clearInterval(id);
    // The countdown restarts only when it is paused or resumed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const clock = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
  return (
    <div className="g-timer">
      <p className={left === 0 ? 'up' : ''}>{left === 0 ? 'Time' : clock}</p>
      <span className="track">
        <span className="fill" style={{ width: `${(left / total) * 100}%`, animation: 'none' }} />
      </span>
      <div className="row">
        {left > 0 && (
          <button type="button" onClick={() => setRunning(!running)}>
            {running ? 'Pause' : 'Resume'}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            told.current = false;
            setLeft(total);
            setRunning(false);
          }}
        >
          Reset
        </button>
      </div>
    </div>
  );
}
