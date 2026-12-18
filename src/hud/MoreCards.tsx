import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Picture } from './Board';
import { NicheCard } from './NicheCards';
import type { MoreVisual } from './more';

/* The drawings for the fifty extra kinds of graphic. Every field was checked in more.ts, so here they are only read. */

type R = Record<string, unknown>;
const list = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number => (typeof value === 'number' ? value : 0);
const has = (value: unknown) => value !== undefined && value !== '';
const fmt = (value: number) => (Math.abs(value) >= 100 ? Math.round(value).toLocaleString() : String(Math.round(value * 10) / 10));
const rise = (i: number, base = 0.1): CSSProperties => ({ animationDelay: `${base + Math.min(i, 14) * 0.06}s` });
const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);

const TONES = ['#7cc4ff', '#56f0a8', '#ffb454', '#c79bff', '#ff7676', '#5fe1e6', '#f5e86a', '#9fb7d4'];

function Bar({ value, tone }: { value: number; tone?: string }) {
  return (
    <span className="m-track">
      <span className="m-fill" style={{ width: `${value}%`, ...(tone ? { background: tone } : {}) }} />
    </span>
  );
}

function Lines({ items, ordered }: { items: string[]; ordered?: boolean }) {
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <Tag className="m-lines">
      {items.map((item, i) => (
        <li key={i} style={rise(i)}>
          {item}
        </li>
      ))}
    </Tag>
  );
}

function arcPath(cx: number, cy: number, r: number, from: number, to: number) {
  const a0 = ((from - 90) * Math.PI) / 180;
  const a1 = ((to - 90) * Math.PI) / 180;
  const large = to - from > 180 ? 1 : 0;
  return `M${cx + r * Math.cos(a0)},${cy + r * Math.sin(a0)} A${r},${r} 0 ${large} 1 ${cx + r * Math.cos(a1)},${cy + r * Math.sin(a1)}`;
}

function daysUntil(date: string, time?: string) {
  const target = new Date(`${date}T${time ?? '00:00'}:00`);
  return target.getTime() - Date.now();
}

function Countdown({ v }: { v: R }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((x) => x + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = daysUntil(str(v.date), str(v.time) || undefined);
  const past = left <= 0;
  const s = Math.abs(Math.floor(left / 1000));
  const parts = [
    [Math.floor(s / 86400), 'days'],
    [Math.floor((s % 86400) / 3600), 'hours'],
    [Math.floor((s % 3600) / 60), 'min'],
    [s % 60, 'sec'],
  ] as const;
  return (
    <div className="m-countdown">
      <div className="m-cd-row">
        {parts.map(([value, unit], i) => (
          <div key={unit} style={rise(i)}>
            <b>{String(value).padStart(unit === 'days' ? 1 : 2, '0')}</b>
            <span>{unit}</span>
          </div>
        ))}
      </div>
      <p className="m-sub">
        {past ? 'Since ' : 'Until '}
        {str(v.label) || str(v.date)}
        {has(v.note) ? `. ${str(v.note)}` : ''}
      </p>
    </div>
  );
}

const SKY: Record<string, string> = { sun: '\u2600', partly: '\u26c5', cloud: '\u2601', rain: '\u2614', storm: '\u26a1', snow: '\u2744', fog: '\u2592', wind: '\u2248', night: '\u263e' };

const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
const STAGE_TONE: Record<string, string> = { awake: '#ff9b7a', rem: '#7cc4ff', core: '#3f7fd0', deep: '#2a3f9c' };
const STAGE_ROW: Record<string, number> = { awake: 0, rem: 1, core: 2, deep: 3 };
const EFFORT_TONE = ['', '#3f7fd0', '#56f0a8', '#f5e86a', '#ffb454', '#ff7676'];

export function MoreCard({ visual }: { visual: MoreVisual }): ReactNode {
  const v = visual as R;
  switch (visual.type) {
    case 'rings': {
      const rings = list<R>(v.rings);
      return (
        <div className="m-rings">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {rings.map((ring, i) => {
              const r = 52 - i * 12;
              const share = Math.min(1, num(ring.value) / Math.max(1e-9, num(ring.target)));
              return (
                <g key={i}>
                  <circle cx="60" cy="60" r={r} className="m-ring-bg" />
                  {share > 0 && <path d={arcPath(60, 60, r, 0, Math.max(1, share * 359.9))} stroke={TONES[i]} className="m-ring" />}
                </g>
              );
            })}
          </svg>
          <ul>
            {rings.map((ring, i) => (
              <li key={i} style={rise(i)}>
                <i style={{ background: TONES[i] }} />
                <span>{str(ring.label)}</span>
                <b>
                  {fmt(num(ring.value))}/{fmt(num(ring.target))}
                  {has(ring.unit) ? ` ${str(ring.unit)}` : ''}
                </b>
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 'gauge': {
      const min = num(v.min);
      const max = num(v.max);
      const share = Math.max(0, Math.min(1, (num(v.value) - min) / (max - min)));
      const good = str(v.good);
      const tone = !good ? '#7cc4ff' : (good === 'high') === share >= 0.5 ? '#56f0a8' : '#ffb454';
      return (
        <div className="m-gauge">
          <svg viewBox="0 0 200 116" aria-hidden="true">
            <path d={arcPath(100, 100, 80, -90, 90)} className="m-ring-bg" />
            {share > 0 && <path d={arcPath(100, 100, 80, -90, -90 + share * 180)} stroke={tone} className="m-ring" />}
            <text x="100" y="92" className="m-gauge-val">
              {fmt(num(v.value))}
            </text>
            <text x="22" y="114" className="m-tick">
              {fmt(min)}
            </text>
            <text x="178" y="114" className="m-tick end">
              {fmt(max)}
            </text>
          </svg>
          <p className="m-sub">
            {str(v.label)}
            {has(v.unit) ? ` (${str(v.unit)})` : ''}
          </p>
        </div>
      );
    }
    case 'donut': {
      const parts = list<R>(v.parts);
      const total = parts.reduce((sum, p) => sum + num(p.value), 0) || 1;
      let at = 0;
      return (
        <div className="m-rings">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {parts.map((part, i) => {
              const span = (num(part.value) / total) * 359.9;
              const d = arcPath(60, 60, 44, at, at + Math.max(0.5, span - 1.5));
              at += span;
              return <path key={i} d={d} stroke={TONES[i % TONES.length]} className="m-donut" />;
            })}
            <text x="60" y="66" className="m-donut-mid">
              {str(v.center) || fmt(total)}
            </text>
          </svg>
          <ul>
            {parts.map((part, i) => (
              <li key={i} style={rise(i)}>
                <i style={{ background: TONES[i % TONES.length] }} />
                <span>{str(part.label)}</span>
                <b>
                  {fmt(num(part.value))}
                  {has(v.unit) ? ` ${str(v.unit)}` : ''} · {Math.round((num(part.value) / total) * 100)}%
                </b>
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 'heatmap': {
      const days = list<R>(v.days);
      const byDay = new Map(days.map((d) => [str(d.date), num(d.value)]));
      const dates = [...byDay.keys()].sort();
      const top = Math.max(...byDay.values(), 1);
      const first = new Date(`${dates[0]}T12:00:00Z`);
      const last = new Date(`${dates[dates.length - 1]}T12:00:00Z`);
      first.setUTCDate(first.getUTCDate() - first.getUTCDay());
      const cells: Array<{ date: string; value: number | undefined }> = [];
      for (const d = new Date(first); d <= last; d.setUTCDate(d.getUTCDate() + 1)) {
        const key = d.toISOString().slice(0, 10);
        cells.push({ date: key, value: byDay.get(key) });
      }
      return (
        <div className="m-heat">
          <div className="m-heat-grid" style={{ gridTemplateColumns: `repeat(${Math.ceil(cells.length / 7)}, 1fr)` }}>
            {cells.map((cell) => (
              <span
                key={cell.date}
                title={`${cell.date}: ${cell.value === undefined ? 'nothing' : `${fmt(cell.value)}${has(v.unit) ? ` ${str(v.unit)}` : ''}`}`}
                style={{ opacity: cell.value === undefined ? 0.12 : 0.25 + 0.75 * (cell.value / top) }}
              />
            ))}
          </div>
          <p className="m-sub">
            {dates[0]} to {dates[dates.length - 1]} · {days.length} days logged
          </p>
        </div>
      );
    }
    case 'splits': {
      const splits = list<R>(v.splits);
      const secs = splits.map((s) => num(s.seconds));
      const fast = Math.min(...secs);
      const slow = Math.max(...secs);
      return (
        <div className="m-bars">
          {splits.map((s, i) => (
            <div key={i} className="m-bar-row" style={rise(i)}>
              <span>{str(s.label)}</span>
              <Bar value={slow === fast ? 100 : 35 + 65 * ((slow - num(s.seconds)) / (slow - fast))} tone={num(s.seconds) === fast ? '#56f0a8' : undefined} />
              <b>{str(s.pace) || str(s.time)}</b>
            </div>
          ))}
        </div>
      );
    }
    case 'zones': {
      const zones = list<R>(v.zones);
      const total = zones.reduce((sum, z) => sum + num(z.minutes), 0) || 1;
      const tones = ['#9fb7d4', '#7cc4ff', '#56f0a8', '#ffb454', '#ff7676', '#c79bff'];
      return (
        <div className="m-zones">
          <div className="m-stack">
            {zones.map((z, i) => (
              <span key={i} style={{ width: `${pct(num(z.minutes), total)}%`, background: tones[i] }} title={str(z.label)} />
            ))}
          </div>
          <ul>
            {zones.map((z, i) => (
              <li key={i} style={rise(i)}>
                <i style={{ background: tones[i] }} />
                <span>{str(z.label)}</span>
                <b>
                  {fmt(num(z.minutes))} min · {Math.round(pct(num(z.minutes), total))}%
                </b>
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 'forecast': {
      const periods = list<R>(v.periods);
      const unit = str(v.unit) || '°';
      return (
        <div className="m-forecast">
          {has(v.place) && <p className="m-sub">{str(v.place)}</p>}
          <div className="m-fc-row">
            {periods.map((p, i) => (
              <div key={i} style={rise(i)}>
                <span>{str(p.label)}</span>
                <i aria-label={str(p.sky)}>{SKY[str(p.sky)] ?? '?'}</i>
                <b>{has(p.temp) ? `${fmt(num(p.temp))}${unit}` : has(p.high) ? `${fmt(num(p.high))}${unit}` : ''}</b>
                {has(p.low) && <small>{`${fmt(num(p.low))}${unit}`}</small>}
                {has(p.rain) && <em>{fmt(num(p.rain))}%</em>}
              </div>
            ))}
          </div>
        </div>
      );
    }
    case 'countdown':
      return <Countdown v={v} />;
    case 'agenda': {
      const blocks = list<R>(v.blocks);
      const start = Math.min(...blocks.map((x) => toMin(str(x.start))));
      const end = Math.max(...blocks.map((x) => toMin(str(x.end))));
      const span = Math.max(60, end - start);
      return (
        <div className="m-agenda" style={{ height: Math.min(420, Math.max(160, span * 0.55)) }}>
          {blocks.map((x, i) => {
            const top = ((toMin(str(x.start)) - start) / span) * 100;
            const height = Math.max(5, ((toMin(str(x.end)) - toMin(str(x.start))) / span) * 100);
            return (
              <div key={i} className={`m-block k-${str(x.kind) || 'other'}`} style={{ top: `${top}%`, height: `${height}%`, ...rise(i) }}>
                <time>
                  {str(x.start)}-{str(x.end)}
                </time>
                <span>{str(x.label)}</span>
              </div>
            );
          })}
        </div>
      );
    }
    case 'week':
      return (
        <div className="m-week">
          {list<R>(v.days).map((d, i) => (
            <div key={i} style={rise(i)}>
              <h3>{str(d.day)}</h3>
              {list<string>(d.items).map((item, j) => (
                <p key={j}>{item}</p>
              ))}
              {!list(d.items).length && <p className="m-dim">Free</p>}
            </div>
          ))}
        </div>
      );
    case 'kanban':
      return (
        <div className="m-kanban" style={{ gridTemplateColumns: `repeat(${list(v.columns).length}, minmax(0,1fr))` }}>
          {list<R>(v.columns).map((c, i) => (
            <div key={i}>
              <h3>
                {str(c.name)} <small>{list(c.items).length}</small>
              </h3>
              {list<string>(c.items).map((item, j) => (
                <p key={j} style={rise(j)}>
                  {item}
                </p>
              ))}
            </div>
          ))}
        </div>
      );
    case 'matrix':
      return (
        <div className="m-matrix">
          {(
            [
              ['now', 'Do now', 'Urgent, important'],
              ['plan', 'Schedule', 'Important'],
              ['hand', 'Hand off', 'Urgent'],
              ['drop', 'Drop', 'Neither'],
            ] as const
          ).map(([key, name, hint], i) => (
            <div key={key} className={`q-${key}`} style={rise(i)}>
              <h3>
                {name} <small>{hint}</small>
              </h3>
              {list<string>(v[key]).map((item, j) => (
                <p key={j}>{item}</p>
              ))}
            </div>
          ))}
        </div>
      );
    case 'steps':
      return (
        <ol className="m-steps">
          {list<R>(v.steps).map((s, i) => (
            <li key={i} style={rise(i)}>
              <b>{str(s.title)}</b>
              {has(s.detail) && <span>{str(s.detail)}</span>}
            </li>
          ))}
        </ol>
      );
    case 'scoreboard': {
      const home = v.home as R;
      const away = v.away as R;
      return (
        <div className="m-score">
          <div className={num(home.score) >= num(away.score) ? 'lead' : ''}>
            <span>{str(home.name)}</span>
            <b>{fmt(num(home.score))}</b>
          </div>
          <em>{str(v.status) || 'vs'}</em>
          <div className={num(away.score) >= num(home.score) ? 'lead' : ''}>
            <span>{str(away.name)}</span>
            <b>{fmt(num(away.score))}</b>
          </div>
        </div>
      );
    }
    case 'leaderboard':
      return (
        <ol className="m-leader">
          {list<R>(v.rows).map((row, i) => (
            <li key={i} className={row.you ? 'you' : ''} style={rise(i)}>
              <i>{i + 1}</i>
              <span>
                {str(row.name)}
                {has(row.note) && <small>{str(row.note)}</small>}
              </span>
              <b>{str(row.value)}</b>
            </li>
          ))}
        </ol>
      );
    case 'versus':
      return (
        <div className="m-versus">
          <div className="m-vs-head">
            <b>{str(v.a)}</b>
            <b>{str(v.b)}</b>
          </div>
          {list<R>(v.rows).map((row, i) => {
            const av = num(row.a);
            const bv = num(row.b);
            const top = Math.max(Math.abs(av), Math.abs(bv), 1e-9);
            const aWins = row.lower ? av < bv : av > bv;
            const bWins = row.lower ? bv < av : bv > av;
            return (
              <div key={i} className="m-vs-row" style={rise(i)}>
                <span className={aWins ? 'win' : ''}>{str(row.shownA) || fmt(av)}</span>
                <span className="m-vs-bar left">
                  <i style={{ width: `${pct(Math.abs(av), top)}%` }} className={aWins ? 'win' : ''} />
                </span>
                <em>{str(row.label)}</em>
                <span className="m-vs-bar">
                  <i style={{ width: `${pct(Math.abs(bv), top)}%` }} className={bWins ? 'win' : ''} />
                </span>
                <span className={bWins ? 'win' : ''}>{str(row.shownB) || fmt(bv)}</span>
              </div>
            );
          })}
        </div>
      );
    case 'radar': {
      const axes = list<R>(v.axes);
      const max = num(v.max) || Math.max(...axes.map((x) => num(x.value)), 1);
      const point = (i: number, share: number) => {
        const angle = (i / axes.length) * Math.PI * 2 - Math.PI / 2;
        return [100 + 70 * share * Math.cos(angle), 100 + 70 * share * Math.sin(angle)];
      };
      const shape = axes.map((x, i) => point(i, Math.min(1, num(x.value) / max)).join(',')).join(' ');
      return (
        <svg viewBox="0 0 200 200" className="m-radar" role="img" aria-label={axes.map((x) => `${str(x.label)} ${fmt(num(x.value))}`).join(', ')}>
          {[0.25, 0.5, 0.75, 1].map((ring) => (
            <polygon key={ring} points={axes.map((_, i) => point(i, ring).join(',')).join(' ')} className="m-grid" />
          ))}
          <polygon points={shape} className="m-shape" />
          {axes.map((x, i) => {
            const [lx, ly] = point(i, 1.22);
            return (
              <text key={i} x={lx} y={ly} className="m-tick mid">
                {str(x.label)}
              </text>
            );
          })}
        </svg>
      );
    }
    case 'scatter': {
      const points = list<R>(v.points);
      const xs = points.map((p) => num(p.x));
      const ys = points.map((p) => num(p.y));
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const X = (x: number) => 26 + ((x - x0) / (x1 - x0 || 1)) * 280;
      const Y = (y: number) => 146 - ((y - y0) / (y1 - y0 || 1)) * 130;
      return (
        <svg viewBox="0 0 320 170" className="m-scatter" role="img" aria-label={`${str(v.y)} against ${str(v.x)}`}>
          <line x1="26" y1="150" x2="310" y2="150" className="m-axis" />
          <line x1="26" y1="10" x2="26" y2="150" className="m-axis" />
          {points.map((p, i) => (
            <g key={i}>
              <circle cx={X(num(p.x))} cy={Y(num(p.y))} r="3.6" className="m-dot" />
              {has(p.label) && (
                <text x={X(num(p.x)) + 5} y={Y(num(p.y)) - 5} className="m-tick">
                  {str(p.label)}
                </text>
              )}
            </g>
          ))}
          <text x="310" y="166" className="m-tick end">
            {str(v.x)}
          </text>
          <text x="4" y="10" className="m-tick">
            {str(v.y)}
          </text>
        </svg>
      );
    }
    case 'funnel': {
      const stages = list<R>(v.stages);
      const top = Math.max(...stages.map((s) => num(s.value)), 1);
      return (
        <div className="m-funnel">
          {stages.map((s, i) => (
            <div key={i} style={{ width: `${Math.max(18, pct(num(s.value), top))}%`, ...rise(i) }}>
              <span>{str(s.label)}</span>
              <b>
                {fmt(num(s.value))}
                {has(v.unit) ? ` ${str(v.unit)}` : ''}
                {i > 0 && num(stages[i - 1].value) > 0 ? ` · ${Math.round((num(s.value) / num(stages[i - 1].value)) * 100)}%` : ''}
              </b>
            </div>
          ))}
        </div>
      );
    }
    case 'waterfall': {
      const start = v.start as R;
      const changes = list<R>(v.changes);
      const steps: Array<{ label: string; from: number; to: number; kind: string }> = [{ label: str(start.label), from: 0, to: num(start.value), kind: 'base' }];
      let run = num(start.value);
      for (const c of changes) {
        steps.push({ label: str(c.label), from: run, to: run + num(c.value), kind: num(c.value) >= 0 ? 'up' : 'down' });
        run += num(c.value);
      }
      steps.push({ label: str(v.end) || 'Result', from: 0, to: run, kind: 'base' });
      const values = steps.flatMap((s) => [s.from, s.to]);
      const lo = Math.min(0, ...values);
      const hi = Math.max(...values, 1);
      const X = (x: number) => ((x - lo) / (hi - lo)) * 100;
      return (
        <div className="m-fall">
          {steps.map((s, i) => (
            <div key={i} className="m-bar-row" style={rise(i)}>
              <span>{s.label}</span>
              <span className="m-track bare">
                <i className={`k-${s.kind}`} style={{ left: `${X(Math.min(s.from, s.to))}%`, width: `${Math.max(1, Math.abs(X(s.to) - X(s.from)))}%` }} />
              </span>
              <b>
                {s.kind === 'up' ? '+' : ''}
                {fmt(s.kind === 'base' ? s.to : s.to - s.from)}
                {has(v.unit) ? ` ${str(v.unit)}` : ''}
              </b>
            </div>
          ))}
        </div>
      );
    }
    case 'kpis':
      return (
        <div className="m-kpis">
          {list<R>(v.items).map((item, i) => {
            const trend = list<number>(item.trend);
            const lo = Math.min(...trend);
            const hi = Math.max(...trend);
            const line = trend.map((value, j) => `${(j / Math.max(1, trend.length - 1)) * 100},${28 - ((value - lo) / (hi - lo || 1)) * 26}`).join(' ');
            return (
              <div key={i} style={rise(i)}>
                <span>{str(item.label)}</span>
                <b>{str(item.shown)}</b>
                {has(item.delta) && <em className={item.good === false ? 'bad' : item.good ? 'good' : ''}>{str(item.delta)}</em>}
                {trend.length > 1 && (
                  <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
                    <polyline points={line} />
                  </svg>
                )}
              </div>
            );
          })}
        </div>
      );
    case 'metric':
      return (
        <div className="m-metric">
          <b>{str(v.shown)}</b>
          <span>{str(v.label)}</span>
          {has(v.delta) && <em className={v.good === false ? 'bad' : v.good ? 'good' : ''}>{str(v.delta)}</em>}
          {has(v.context) && <p className="m-sub">{str(v.context)}</p>}
        </div>
      );
    case 'quote':
      return (
        <figure className="m-quote">
          <blockquote>{str(v.text)}</blockquote>
          {(has(v.by) || has(v.source)) && <figcaption>{[str(v.by), str(v.source)].filter(Boolean).join(', ')}</figcaption>}
        </figure>
      );
    case 'term':
      return (
        <div className="m-term">
          <h3>
            {str(v.word)} {has(v.kind) && <small>{str(v.kind)}</small>}
          </h3>
          <p>{str(v.meaning)}</p>
          {has(v.example) && <p className="m-example">{str(v.example)}</p>}
          {list(v.related).length > 0 && (
            <p className="m-chips">
              {list<string>(v.related).map((word) => (
                <span key={word}>{word}</span>
              ))}
            </p>
          )}
        </div>
      );
    case 'phrase':
      return (
        <div className="m-term">
          <h3>
            {str(v.text)} {has(v.lang) && <small>{str(v.lang)}</small>}
          </h3>
          {has(v.say) && <p className="m-say">{str(v.say)}</p>}
          <p>{str(v.means)}</p>
          {has(v.note) && <p className="m-example">{str(v.note)}</p>}
        </div>
      );
    case 'formula':
      return (
        <div className="m-formula">
          <p className="m-expr">{str(v.expr)}</p>
          {list<R>(v.where).map((w, i) => (
            <p key={i} style={rise(i)}>
              <b>{str(w.sym)}</b> {str(w.meaning)}
            </p>
          ))}
          {has(v.note) && <p className="m-sub">{str(v.note)}</p>}
        </div>
      );
    case 'code':
      return (
        <div className="m-code">
          {has(v.lang) && <span>{str(v.lang)}</span>}
          <pre>
            <code>{str(v.code)}</code>
          </pre>
          {has(v.note) && <p className="m-sub">{str(v.note)}</p>}
        </div>
      );
    case 'route':
      return (
        <ol className="m-route">
          {list<R>(v.stops).map((s, i) => (
            <li key={i} style={rise(i)}>
              <b>{str(s.name)}</b>
              {has(s.detail) && <span>{str(s.detail)}</span>}
              {has(s.leg) && <em>{str(s.leg)}</em>}
            </li>
          ))}
        </ol>
      );
    case 'recipe':
      return (
        <div className="m-recipe">
          <p className="m-chips">
            {[has(v.serves) && `Serves ${str(v.serves)}`, str(v.time), has(v.kcal) && `${fmt(num(v.kcal))} kcal`, has(v.protein) && `${fmt(num(v.protein))} g protein`].filter(Boolean).map((chip) => (
              <span key={String(chip)}>{chip}</span>
            ))}
          </p>
          <div className="m-two">
            <Lines items={list<string>(v.ingredients)} />
            {list(v.steps).length > 0 && <Lines items={list<string>(v.steps)} ordered />}
          </div>
        </div>
      );
    case 'meals': {
      const meals = list<R>(v.meals);
      const kcal = meals.reduce((sum, m) => sum + num(m.kcal), 0);
      const protein = meals.reduce((sum, m) => sum + num(m.protein), 0);
      return (
        <div className="m-meals">
          {meals.map((m, i) => (
            <div key={i} style={rise(i)}>
              <h3>{str(m.name)}</h3>
              <p>{str(m.items)}</p>
              <b>{[has(m.kcal) && `${fmt(num(m.kcal))} kcal`, has(m.protein) && `${fmt(num(m.protein))} g`].filter(Boolean).join(' · ')}</b>
            </div>
          ))}
          <p className="m-total">
            Total {fmt(kcal)} kcal{has(v.targetKcal) ? ` of ${fmt(num(v.targetKcal))}` : ''} · {fmt(protein)} g protein{has(v.targetProtein) ? ` of ${fmt(num(v.targetProtein))}` : ''}
          </p>
        </div>
      );
    }
    case 'workout':
      return (
        <div className="m-workout">
          {has(v.focus) && <p className="m-sub">{str(v.focus)}</p>}
          {list<R>(v.exercises).map((x, i) => (
            <div key={i} className="m-ex" style={rise(i)}>
              <span>{str(x.name)}</span>
              <b>
                {has(x.sets) ? `${fmt(num(x.sets))} x ` : ''}
                {str(x.reps)}
              </b>
              <em>{[str(x.load), has(x.rest) ? `rest ${str(x.rest)}` : ''].filter(Boolean).join(' · ')}</em>
            </div>
          ))}
        </div>
      );
    case 'intervals': {
      const blocks = list<R>(v.blocks);
      const total = blocks.reduce((sum, x) => sum + num(x.minutes), 0) || 1;
      return (
        <div className="m-intervals">
          <div className="m-iv">
            {blocks.map((x, i) => (
              <span key={i} title={`${str(x.label)}: ${fmt(num(x.minutes))} min`} style={{ width: `${pct(num(x.minutes), total)}%`, height: `${num(x.effort) * 20}%`, background: EFFORT_TONE[Math.round(num(x.effort))] }} />
            ))}
          </div>
          <p className="m-sub">
            {has(v.sport) ? `${str(v.sport)} · ` : ''}
            {fmt(total)} min in {blocks.length} blocks
          </p>
          <ul className="m-lines">
            {blocks.map((x, i) => (
              <li key={i}>
                {fmt(num(x.minutes))} min {str(x.label)}
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 'raceplan':
      return (
        <div className="m-race">
          {has(v.race) && <p className="m-sub">{str(v.race)}</p>}
          {list<R>(v.legs).map((leg, i) => (
            <div key={i} className="m-leg" style={rise(i)}>
              <b>{str(leg.leg)}</b>
              <span>{str(leg.distance)}</span>
              <span>{str(leg.pace)}</span>
              <strong>{str(leg.target)}</strong>
              {has(leg.note) && <em>{str(leg.note)}</em>}
            </div>
          ))}
          {has(v.total) && <p className="m-total">Finish {str(v.total)}</p>}
        </div>
      );
    case 'pace':
      return (
        <div className="m-pace">
          <div className="m-pace-main">
            <b>{str(v.pace)}</b>
            <span>{[str(v.distance), str(v.time), str(v.speed)].filter(Boolean).join(' · ')}</span>
          </div>
          {list<R>(v.predictions).map((p, i) => (
            <p key={i} className="m-ex" style={rise(i)}>
              <span>{str(p.label)}</span>
              <b>{str(p.time)}</b>
            </p>
          ))}
        </div>
      );
    case 'budget':
      return (
        <div className="m-bars">
          {list<R>(v.items).map((item, i) => {
            const over = num(item.spent) > num(item.limit);
            return (
              <div key={i} className="m-bar-row" style={rise(i)}>
                <span>{str(item.label)}</span>
                <Bar value={pct(num(item.spent), num(item.limit))} tone={over ? '#ff7676' : undefined} />
                <b className={over ? 'bad' : ''}>
                  {str(v.unit)}
                  {fmt(num(item.spent))} / {str(v.unit)}
                  {fmt(num(item.limit))}
                </b>
              </div>
            );
          })}
        </div>
      );
    case 'habits': {
      const labels = list<string>(v.labels);
      return (
        <table className="m-habits">
          {labels.length > 0 && (
            <thead>
              <tr>
                <td />
                {labels.map((l, i) => (
                  <th key={i}>{l}</th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {list<R>(v.habits).map((h, i) => (
              <tr key={i} style={rise(i)}>
                <th>{str(h.name)}</th>
                {Array.from({ length: Math.max(labels.length, list(h.days).length) }, (_, j) => (
                  <td key={j}>
                    <i className={list<boolean>(h.days)[j] ? 'on' : ''} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    case 'ratings': {
      const max = num(v.max) || 10;
      return (
        <div className="m-bars">
          {list<R>(v.items).map((item, i) => (
            <div key={i} className="m-bar-row" style={rise(i)}>
              <span>
                {str(item.label)}
                {has(item.note) && <small>{str(item.note)}</small>}
              </span>
              <span className="m-dots">
                {Array.from({ length: Math.min(10, Math.round(max)) }, (_, j) => (
                  <i key={j} className={j < Math.round((num(item.score) / max) * Math.min(10, max)) ? 'on' : ''} />
                ))}
              </span>
              <b>
                {fmt(num(item.score))}/{fmt(max)}
              </b>
            </div>
          ))}
        </div>
      );
    }
    case 'decision': {
      const options = list<string>(v.options);
      const criteria = list<R>(v.criteria);
      const totals = options.map((_, i) => criteria.reduce((sum, c) => sum + num(c.weight) * num(list<number>(c.scores)[i]), 0));
      const best = totals.indexOf(Math.max(...totals));
      return (
        <table className="m-decide">
          <thead>
            <tr>
              <td />
              {options.map((name, i) => (
                <th key={i} className={i === best ? 'win' : ''}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {criteria.map((c, r) => (
              <tr key={r} style={rise(r)}>
                <th>
                  {str(c.name)} <small>x{fmt(num(c.weight))}</small>
                </th>
                {list<number>(c.scores).map((score, i) => (
                  <td key={i}>{fmt(score)}</td>
                ))}
              </tr>
            ))}
            <tr className="m-sum">
              <th>Weighted</th>
              {totals.map((total, i) => (
                <td key={i} className={i === best ? 'win' : ''}>
                  {fmt(total)}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      );
    }
    case 'outline':
      return (
        <ul className="m-outline">
          {list<R>(v.nodes).map((node, i) => (
            <li key={i} style={{ paddingLeft: `${num(node.level) * 16}px`, ...rise(i) }} className={`l${num(node.level)}`}>
              {str(node.text)}
            </li>
          ))}
        </ul>
      );
    case 'flow':
      return (
        <div className="m-flow">
          {list<R>(v.steps).map((s, i) => (
            <div key={i} style={rise(i)}>
              <b>{str(s.label)}</b>
              {has(s.note) && <span>{str(s.note)}</span>}
            </div>
          ))}
        </div>
      );
    case 'cycle': {
      const stages = list<string>(v.stages);
      return (
        <svg viewBox="0 0 220 220" className="m-cycle" role="img" aria-label={stages.join(', then ')}>
          <circle cx="110" cy="110" r="72" className="m-ring-bg" />
          {stages.map((stage, i) => {
            const angle = (i / stages.length) * Math.PI * 2 - Math.PI / 2;
            const x = 110 + 72 * Math.cos(angle);
            const y = 110 + 72 * Math.sin(angle);
            return (
              <g key={i}>
                <circle cx={x} cy={y} r="5" className="m-dot" />
                <text x={x} y={y + (Math.sin(angle) >= 0 ? 18 : -10)} className="m-tick mid">
                  {stage}
                </text>
              </g>
            );
          })}
          <text x="110" y="114" className="m-donut-mid small">
            {str(v.center)}
          </text>
        </svg>
      );
    }
    case 'eras': {
      const spans = list<R>(v.spans);
      const lo = Math.min(...spans.map((s) => num(s.from)));
      const hi = Math.max(...spans.map((s) => num(s.to)));
      const X = (year: number) => ((year - lo) / (hi - lo || 1)) * 100;
      return (
        <div className="m-eras">
          {spans.map((s, i) => (
            <div key={i} className="m-era" style={rise(i)}>
              <span>
                {str(s.label)} <small>{num(s.from) === num(s.to) ? num(s.from) : `${num(s.from)}-${num(s.to)}`}</small>
              </span>
              <span className="m-track bare">
                <i style={{ left: `${X(num(s.from))}%`, width: `${Math.max(1.5, X(num(s.to)) - X(num(s.from)))}%`, background: TONES[i % TONES.length] }} />
              </span>
              {has(s.note) && <em>{str(s.note)}</em>}
            </div>
          ))}
          <p className="m-axis-row">
            <span>{lo}</span>
            <span>{hi}</span>
          </p>
        </div>
      );
    }
    case 'profile':
    case 'place':
      return (
        <div className="m-profile">
          {has(v.q) && (
            <div className="m-pic g-images">
              <Picture by="q" value={str(v.q)} label={str(v.name)} delay={0} />
            </div>
          )}
          <div>
            <h3>{str(v.name)}</h3>
            <p className="m-sub">{[str(v.role), str(v.years), str(v.region)].filter(Boolean).join(' · ')}</p>
            {visual.type === 'profile' ? (
              <Lines items={list<string>(v.facts)} />
            ) : (
              <dl>
                {list<R>(v.facts).map((f, i) => (
                  <div key={i}>
                    <dt>{str(f.label)}</dt>
                    <dd>{str(f.value)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </div>
      );
    case 'source':
      return (
        <div className="m-term">
          <h3>{str(v.work)}</h3>
          <p className="m-sub">{[str(v.author), str(v.year)].filter(Boolean).join(', ')}</p>
          <Lines items={list<string>(v.points)} />
        </div>
      );
    case 'spectrum':
      return (
        <div className="m-spectrum">
          <div className="m-spec-line">
            {list<R>(v.items).map((item, i) => (
              <span key={i} style={{ left: `${num(item.at)}%`, top: `${(i % 3) * 24}px`, ...rise(i) }}>
                <i />
                {str(item.label)}
              </span>
            ))}
          </div>
          <p className="m-axis-row">
            <span>{str(v.left)}</span>
            <span>{str(v.right)}</span>
          </p>
        </div>
      );
    case 'venn':
      return (
        <div className="m-venn">
          <div className="a">
            <h3>{str(v.a)} only</h3>
            {list<string>(v.onlyA).map((x) => (
              <p key={x}>{x}</p>
            ))}
          </div>
          <div className="both">
            <h3>Both</h3>
            {list<string>(v.both).map((x) => (
              <p key={x}>{x}</p>
            ))}
          </div>
          <div className="b">
            <h3>{str(v.b)} only</h3>
            {list<string>(v.onlyB).map((x) => (
              <p key={x}>{x}</p>
            ))}
          </div>
        </div>
      );
    case 'alert':
      return (
        <div className={`m-alert l-${str(v.level) || 'info'}`}>
          <p>{str(v.text)}</p>
          {has(v.action) && <b>{str(v.action)}</b>}
        </div>
      );
    case 'goal': {
      const stones = list<R>(v.milestones);
      const done = stones.filter((s) => s.done).length;
      const left = has(v.due) ? Math.ceil(daysUntil(str(v.due)) / 86400000) : null;
      return (
        <div className="m-goal">
          <h3>{str(v.goal)}</h3>
          <p className="m-sub">
            {stones.length ? `${done} of ${stones.length} done` : ''}
            {left !== null ? `${stones.length ? ' · ' : ''}${left >= 0 ? `${left} days left` : `${-left} days past due`}` : ''}
          </p>
          {stones.length > 0 && <Bar value={pct(done, stones.length)} tone="#56f0a8" />}
          <ul className="m-checks">
            {stones.map((s, i) => (
              <li key={i} className={s.done ? 'done' : ''} style={rise(i)}>
                <i />
                {str(s.label)}
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 'sleep': {
      const stages = list<R>(v.stages);
      const total = stages.reduce((sum, s) => sum + num(s.minutes), 0) || 1;
      const sums = ['deep', 'core', 'rem', 'awake'].map((stage) => [stage, stages.filter((s) => s.stage === stage).reduce((sum, s) => sum + num(s.minutes), 0)] as const);
      let at = 0;
      const asleep = total - (sums.find(([k]) => k === 'awake')?.[1] ?? 0);
      return (
        <div className="m-sleep">
          <div className="m-sleep-head">
            <b>
              {Math.floor(asleep / 60)}h {Math.round(asleep % 60)}m
            </b>
            <span>{[str(v.night), has(v.bed) && has(v.wake) ? `${str(v.bed)} to ${str(v.wake)}` : '', has(v.score) ? `score ${fmt(num(v.score))}` : ''].filter(Boolean).join(' · ')}</span>
          </div>
          <svg viewBox="0 0 300 80" preserveAspectRatio="none" className="m-hypno" aria-hidden="true">
            {stages.map((s, i) => {
              const x = (at / total) * 300;
              at += num(s.minutes);
              return <rect key={i} x={x} y={STAGE_ROW[str(s.stage)] * 20} width={Math.max(0.6, (num(s.minutes) / total) * 300)} height="18" fill={STAGE_TONE[str(s.stage)]} />;
            })}
          </svg>
          <ul>
            {sums.map(([stage, minutes]) => (
              <li key={stage}>
                <i style={{ background: STAGE_TONE[stage] }} />
                <span>{stage === 'rem' ? 'REM' : stage[0].toUpperCase() + stage.slice(1)}</span>
                <b>
                  {Math.floor(minutes / 60)}h {Math.round(minutes % 60)}m
                </b>
              </li>
            ))}
          </ul>
        </div>
      );
    }
    default:
      return <NicheCard visual={visual} />;
  }
}
