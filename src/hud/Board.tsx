import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { apiFetch } from '../api';
import { Panel } from './charts';
import { doneIn, isoDay, monthGrid, recordDays, streak } from './tracker';
import type { Card, Drawn } from './visual';
import { MoreCard } from './MoreCards';
import { isMore } from './more';

/** Tells Atlas about something he did on a card, in words it can answer. */
type Act = (text: string) => void;

const after = (i: number, base = 0.12): CSSProperties => ({ animationDelay: `${base + i * 0.08}s` });

interface BoardProps {
  cards: Card[];
  slots?: number;
  hint?: string;
  onAct?: Act;
  lead?: ReactNode;
  /** He tapped Keep or Kept on a graphic. */
  onKeep?(card: Card, keep: boolean): void;
  /** A graphic changed under his fingers: a day marked, an entry ticked. */
  onChange?(card: Card, visual: Drawn): void;
  /** No more graphics can be kept, so Keep is switched off on the rest. */
  keepFull?: boolean;
  /** The days he trained, by kind, from his synced records. Trackers fill themselves from these. */
  days?: Record<string, string[]>;
  className?: string;
}

const NO_DAYS: Record<string, string[]> = {};

/** One side of the dashboard: the graphics that have arrived there, then empty slots waiting for the next. */
export function Board({ cards, slots = 2, hint, onAct, lead, onKeep, onChange, keepFull, days = NO_DAYS, className = '' }: BoardProps) {
  const empty = Math.max(0, slots - cards.length);
  return (
    <div className={`col board${cards.length > slots ? ' crowded' : ''} ${className}`}>
      {lead}
      {cards.map((card) => (
        <Panel
          key={card.id}
          id={`card-${card.id}`}
          title={card.visual.title}
          className={`card${card.kept ? ' kept' : ''}`}
          action={
            onKeep && (
              <button
                type="button"
                className="keep"
                aria-pressed={Boolean(card.kept)}
                disabled={!card.kept && keepFull}
                title={card.kept ? 'Stop keeping this on screen' : keepFull ? 'Four are kept already' : 'Keep this on screen'}
                onClick={() => onKeep(card, !card.kept)}
              >
                {card.kept ? 'Kept' : 'Keep'}
              </button>
            )
          }
        >
          <span className="card-scan" aria-hidden="true" />
          <Graphic visual={card.visual} onAct={onAct} onChange={(visual) => onChange?.(card, visual)} days={days} />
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

function Graphic({ visual, onAct, onChange, days }: { visual: Drawn; onAct?: Act; onChange?(visual: Drawn): void; days: Record<string, string[]> }) {
  if (isMore(visual.type)) return <>{MoreCard({ visual: visual as Parameters<typeof MoreCard>[0]['visual'] })}</>;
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
      return <Checklist visual={visual} onChange={onChange} />;
    case 'images':
      return <Pictures visual={visual} />;
    case 'tracker':
      return <Tracker visual={visual} onAct={onAct} onChange={onChange} auto={recordDays(visual, days)} />;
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
    case 'table':
      return <Log visual={visual} />;
    case 'line':
      return <Trend visual={visual} />;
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

/** A cell reads as a figure when it is mostly digits: a distance, a pace, a time. Figures line up on the right. */
const figure = (cell: string) => /^[~≈+-]?[\d.,:/]+\s?[a-z%/°]{0,6}\.?$/i.test(cell.trim());

/** Every entry he asked for, with the headline figures above. The rows scroll inside the card so none is lost. */
function Log({ visual }: { visual: Extract<Drawn, { type: 'table' }> }) {
  const numeric = visual.columns.map((_, c) => {
    const filled = visual.rows.map((row) => row[c]).filter(Boolean);
    return filled.length > 0 && filled.filter(figure).length >= filled.length * 0.6;
  });
  return (
    <div className="g-log">
      {visual.summary && (
        <div className="g-log-sum">
          {visual.summary.map((s, i) => (
            <div key={i} style={after(i)}>
              <b>{s.value}</b>
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      )}
      <div className="g-log-scroll">
        <table>
          <thead>
            <tr>
              {visual.columns.map((column, c) => (
                <th key={c} scope="col" className={numeric[c] ? 'num' : undefined}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visual.rows.map((row, r) => (
              <tr key={r} style={after(Math.min(r, 12), 0.15)}>
                {row.map((cell, c) => (
                  <td key={c} className={numeric[c] ? 'num' : undefined}>
                    {cell || <span className="blank">-</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="g-log-foot">
        <span>
          {visual.rows.length} {visual.rows.length === 1 ? 'entry' : 'entries'}
        </span>
        {visual.note && <span>{visual.note}</span>}
      </p>
    </div>
  );
}

/** A trend line with its points, the latest value large, and the best one marked. */
function Trend({ visual }: { visual: Extract<Drawn, { type: 'line' }> }) {
  const W = 320;
  const H = 120;
  const pad = { l: 6, r: 6, t: 14, b: 18 };
  const values = visual.points.map((p) => p.value);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const x = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / (visual.points.length - 1);
  // Up on the chart always means better: a pace that drops climbs.
  const y = (v: number) => {
    const t = (v - lo) / span;
    return pad.t + (visual.lowerIsBetter ? t : 1 - t) * (H - pad.t - pad.b);
  };
  const line = visual.points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${line} L${x(visual.points.length - 1).toFixed(1)},${H - pad.b} L${x(0).toFixed(1)},${H - pad.b} Z`;
  const best = values.indexOf(visual.lowerIsBetter ? lo : hi);
  const last = visual.points[visual.points.length - 1];
  const first = visual.points[0];
  const reads = (p: { value: number; shown?: string }) => p.shown ?? `${p.value.toLocaleString()}${visual.unit ? ` ${visual.unit}` : ''}`;
  return (
    <div className="g-trend">
      <div className="g-trend-head">
        <div>
          <b>{reads(last)}</b>
          <span>latest, {last.label}</span>
        </div>
        <div>
          <b>{reads(visual.points[best])}</b>
          <span>best, {visual.points[best].label}</span>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${visual.title}: from ${reads(first)} on ${first.label} to ${reads(last)} on ${last.label}`}>
        <defs>
          <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7cc4ff" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#7cc4ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} className="axis" />
        <path d={area} fill="url(#trend-fill)" />
        <path d={line} className="trace" />
        {visual.points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.value)} r={i === best ? 4.5 : 2.6} className={i === best ? 'best' : 'dot'}>
            <title>{`${p.label}: ${reads(p)}`}</title>
          </circle>
        ))}
        <text x={pad.l} y={H - 4} className="tick">
          {first.label}
        </text>
        <text x={W - pad.r} y={H - 4} className="tick end">
          {last.label}
        </text>
      </svg>
    </div>
  );
}

/** A list he can tick off by tapping. The ticks travel with the list, so a kept list comes back as he left it. */
function Checklist({ visual, onChange }: { visual: Extract<Drawn, { type: 'list' }>; onChange?(visual: Drawn): void }) {
  const { items } = visual;
  const done = new Set(visual.ticked ?? []);
  const toggle = (i: number) => {
    const next = new Set(done);
    if (!next.delete(i)) next.add(i);
    const ticked = [...next].sort((a, b) => a - b);
    onChange?.(ticked.length ? { type: 'list', title: visual.title, items, ticked } : { type: 'list', title: visual.title, items });
  };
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

interface Found {
  url: string;
  title: string;
  page: string;
}

// One lookup per picture for as long as the page is open, however often the card is redrawn.
const lookups = new Map<string, Promise<Found | null>>();

/** Looks a picture up by name (`q`) or takes it from a web page (`page`). */
function lookUp(by: 'q' | 'page', value: string): Promise<Found | null> {
  const key = `${by}:${by === 'q' ? value.toLowerCase() : value}`;
  let asked = lookups.get(key);
  if (!asked) {
    asked = apiFetch(`/api/image?${by}=${encodeURIComponent(value)}`)
      .then((response) => response.json() as Promise<Found>)
      .then((found) => (typeof found?.url === 'string' && found.url.startsWith('https://') ? found : null))
      .catch(() => null);
    lookups.set(key, asked);
    // A lookup that found nothing may have been a passing failure: let the next card try again.
    void asked.then((found) => {
      if (!found) lookups.delete(key);
    });
  }
  return asked;
}

const hostOf = (page: string) => {
  try {
    return new URL(page).hostname.replace(/^www\./, '');
  } catch {
    return page;
  }
};

/** One to four pictures. A picture links to the page it came from, which for a product is where he can look closer or buy. */
function Pictures({ visual }: { visual: Extract<Drawn, { type: 'images' }> }) {
  const fromPages = visual.items.some((item) => 'page' in item);
  return (
    <div className={`g-images n${visual.items.length}`}>
      {visual.items.map((item, i) =>
        'page' in item ? (
          <Picture key={`${item.page}-${i}`} by="page" value={item.page} label={item.label} delay={i} />
        ) : (
          <Picture key={`${item.q}-${i}`} by="q" value={item.q} label={item.label} delay={i} />
        ),
      )}
      <p className="source">{fromPages ? 'Tap a picture to open its page' : 'Pictures from Wikipedia'}</p>
    </div>
  );
}

export function Picture({ by, value, label, delay }: { by: 'q' | 'page'; value: string; label?: string; delay: number }) {
  // undefined while looking, null when there is no picture.
  const [found, setFound] = useState<Found | null | undefined>(undefined);
  // The address came back but the picture itself would not load: say so rather than show a broken image.
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    let live = true;
    setFound(undefined);
    setBroken(false);
    void lookUp(by, value).then((answer) => {
      if (live) setFound(answer);
    });
    return () => {
      live = false;
    };
  }, [by, value]);

  const name = label ?? (found?.title || (by === 'page' ? hostOf(value) : value));
  // A picture taken from a page links back to that page even when the page would not give up a picture.
  const link = by === 'page' ? value : (found?.page ?? '');
  const linked = (inner: ReactNode) =>
    link.startsWith('https://') ? (
      <a href={link} target="_blank" rel="noreferrer noopener" title={by === 'page' ? `Open ${hostOf(link)}` : `${found?.title ?? name} on Wikipedia`}>
        {inner}
      </a>
    ) : (
      inner
    );

  if (!found || broken) {
    const waiting = found === undefined;
    return (
      <figure className={waiting ? 'looking' : 'none'} style={after(delay)}>
        {waiting ? <span /> : linked(<span>{broken ? 'Picture did not load. Open the page' : by === 'page' ? `No picture. Open ${hostOf(value)}` : 'No picture found'}</span>)}
        <figcaption>{name}</figcaption>
      </figure>
    );
  }
  return (
    <figure className={by === 'page' ? 'whole' : ''} style={after(delay)}>
      {linked(<img src={found.url} alt={name} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />)}
      <figcaption>{name}</figcaption>
    </figure>
  );
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/**
 * A month calendar of the days he did something. A tap marks or clears a day,
 * up to today; the arrows look back through earlier months. Marking today tells
 * Atlas. Days that come from his synced records (`auto`) are marked as well and
 * cannot be cleared here, since the record is what says they happened.
 */
function Tracker({ visual, onAct, onChange, auto }: { visual: Extract<Drawn, { type: 'tracker' }>; onAct?: Act; onChange?(visual: Drawn): void; auto: string[] }) {
  const [back, setBack] = useState(0);
  const today = new Date();
  const todayIso = isoDay(today);
  const shown = new Date(today.getFullYear(), today.getMonth() - back, 1, 12);
  const year = shown.getFullYear();
  const month = shown.getMonth();
  const monthName = shown.toLocaleDateString([], { month: 'long' });
  const recorded = new Set(auto);
  const marked = new Set([...visual.done, ...auto]);
  const all = [...marked];

  const toggle = (iso: string) => {
    if (recorded.has(iso)) return;
    const done = visual.done.includes(iso) ? visual.done.filter((day) => day !== iso) : [...visual.done, iso].sort();
    onChange?.({ ...visual, done });
    if (iso === todayIso && !marked.has(iso)) {
      const now = [...all, iso];
      onAct?.(`(screen) He marked today on the "${visual.title}" tracker: ${streak(now, today)} days in a row, ${doneIn(now, today.getFullYear(), today.getMonth())} this month.`);
    }
  };

  return (
    <div className="g-tracker">
      <p className="month">
        <button type="button" aria-label="Earlier month" disabled={back >= 24} onClick={() => setBack((b) => b + 1)}>
          &lsaquo;
        </button>
        <span>
          {monthName} {year}
        </span>
        <button type="button" aria-label="Later month" disabled={back === 0} onClick={() => setBack((b) => b - 1)}>
          &rsaquo;
        </button>
      </p>
      <div className="week" aria-hidden="true">
        {WEEKDAYS.map((day, i) => (
          <span key={i}>{day}</span>
        ))}
      </div>
      <div className="days">
        {monthGrid(year, month).map((day, i) => {
          if (day === null) return <span key={i} />;
          const iso = isoDay(new Date(year, month, day, 12));
          const on = marked.has(iso);
          return (
            <button
              key={i}
              type="button"
              className={`${on ? 'on' : ''}${iso === todayIso ? ' today' : ''}${recorded.has(iso) ? ' recorded' : ''}`}
              disabled={iso > todayIso}
              aria-pressed={on}
              aria-label={`${monthName} ${day}${recorded.has(iso) ? ', done, from your records' : on ? ', done' : ''}`}
              title={recorded.has(iso) ? 'From your records' : undefined}
              onClick={() => toggle(iso)}
            >
              {day}
            </button>
          );
        })}
      </div>
      <p className="tally">
        <span>
          <b>{streak(all, today)}</b> in a row
        </span>
        <span>
          <b>{doneIn(all, year, month)}</b> in {monthName}
        </span>
      </p>
    </div>
  );
}
