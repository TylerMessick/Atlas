import { useState, type CSSProperties } from 'react';
import { Panel } from './charts';
import type { Card, Drawn } from './visual';

const after = (i: number, base = 0.12): CSSProperties => ({ animationDelay: `${base + i * 0.08}s` });

/** One side of the dashboard: the graphics that have arrived there, then empty slots waiting for the next. */
export function Board({ cards, slots = 2, hint }: { cards: Card[]; slots?: number; hint?: string }) {
  const empty = Math.max(0, slots - cards.length);
  return (
    <div className="col board">
      {cards.map((card) => (
        <Panel key={card.id} title={card.visual.title} className="card">
          <span className="card-scan" aria-hidden="true" />
          <Graphic visual={card.visual} />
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

function Graphic({ visual }: { visual: Drawn }) {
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
    case 'note':
      return (
        <>
          <p className="g-note">{visual.body}</p>
          {visual.example && <p className="g-example">{visual.example}</p>}
        </>
      );
    case 'quiz':
      return <Quiz visual={visual} />;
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

/** A question he answers by tapping; the right answer and the reason show once he has picked. */
function Quiz({ visual }: { visual: Extract<Drawn, { type: 'quiz' }> }) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <div className="g-quiz">
      <p>{visual.question}</p>
      <div className="options">
        {visual.options.map((option, i) => {
          const shown = picked !== null && (i === visual.answer ? 'right' : i === picked ? 'wrong' : '');
          return (
            <button key={i} type="button" className={shown || ''} style={after(i)} disabled={picked !== null} onClick={() => setPicked(i)}>
              {option}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <p className="why">
          {picked === visual.answer ? 'Correct. ' : 'Not that one. '}
          {visual.why ?? ''}
        </p>
      )}
    </div>
  );
}
