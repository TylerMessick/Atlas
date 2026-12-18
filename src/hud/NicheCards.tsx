import { useState, type CSSProperties, type ReactNode } from 'react';
import type { MoreVisual } from './more';

/* The drawings for the twenty niche kinds of graphic. Every field was checked in more.ts, so here they are only read and worked out. */

type R = Record<string, unknown>;
const list = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number => (typeof value === 'number' ? value : 0);
const has = (value: unknown) => value !== undefined && value !== '';
const round1 = (value: number) => Math.round(value * 10) / 10 || 0;
const rise = (i: number, base = 0.1): CSSProperties => ({ animationDelay: `${base + Math.min(i, 14) * 0.06}s` });
const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));

/** Seconds as m:ss, or h:mm:ss past an hour. */
export function clock(total: number): string {
  const s = Math.max(0, Math.round(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** A 24-hour time as he reads it, 7:05 AM. */
function ampm(hm: string): string {
  const mins = toMin(hm) % 1440;
  const h = Math.floor(mins / 60);
  return `${h % 12 || 12}:${String(mins % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

function Bar({ value, tone }: { value: number; tone?: string }) {
  return (
    <span className="m-track">
      <span className="m-fill" style={{ width: `${value}%`, ...(tone ? { background: tone } : {}) }} />
    </span>
  );
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compassName = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

/** How much of the wind hits him head on (plus) or from behind (minus), and how much from the side. */
export function windParts(from: number, heading: number, speed: number) {
  const rel = ((from - heading) * Math.PI) / 180;
  const head = speed * Math.cos(rel);
  const cross = speed * Math.sin(rel);
  return { head: round1(head), cross: round1(Math.abs(cross)), side: cross >= 0 ? 'right' : 'left' };
}

/** Caffeine left in the body at a minute of the day, halving every `half` hours. */
export function caffeineAt(doses: Array<{ at: string; mg: number }>, minute: number, half: number): number {
  return doses.reduce((sum, d) => {
    const since = minute - toMin(d.at);
    return since < 0 ? sum : sum + d.mg * 0.5 ** (since / 60 / half);
  }, 0);
}

/** Exposure value at ISO 100 from aperture, shutter text like 1/250 or 2, and ISO. */
export function ev100(aperture: number, shutter: string, iso: number): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+(?:\.\d+)?))?\s*"?\s*s?\s*$/.exec(shutter);
  if (!m) return null;
  const seconds = m[2] ? Number(m[1]) / Number(m[2]) : Number(m[1]);
  if (!(seconds > 0)) return null;
  return round1(Math.log2((aperture * aperture) / seconds) - Math.log2(iso / 100));
}

const EV_SCENES: Array<[number, string]> = [
  [16, 'bright sun on snow or sand'],
  [15, 'full sun'],
  [14, 'hazy sun'],
  [13, 'bright overcast'],
  [12, 'overcast'],
  [11, 'open shade or sunset'],
  [9, 'golden hour or deep shade'],
  [8, 'a lit stadium at night'],
  [7, 'a bright room'],
  [5, 'a dim room'],
  [3, 'a lit street at night'],
  [-Infinity, 'moonlight or darker'],
];

/** What a grade still needs: the average on the work left that lands the target. */
export function gradeMath(items: Array<{ weight: number; score?: number }>, target?: number) {
  const total = items.reduce((s, i) => s + i.weight, 0);
  const done = items.filter((i) => typeof i.score === 'number');
  const doneWeight = done.reduce((s, i) => s + i.weight, 0);
  const earned = done.reduce((s, i) => s + (i.weight * (i.score as number)) / 100, 0);
  const leftWeight = total - doneWeight;
  const now = doneWeight > 0 ? (earned / doneWeight) * 100 : null;
  const need = target !== undefined && leftWeight > 0 ? ((target / 100) * total - earned) / leftWeight * 100 : null;
  return { total, now: now === null ? null : round1(now), need: need === null ? null : round1(need), leftWeight };
}

/** Critical swim speed per 100 from a 400 and a 200 time trial, in seconds. */
export const cssPer100 = (t400: number, t200: number) => (t400 - t200) / 2;

const NATO: Record<string, string> = {
  a: 'Alfa', b: 'Bravo', c: 'Charlie', d: 'Delta', e: 'Echo', f: 'Foxtrot', g: 'Golf', h: 'Hotel', i: 'India', j: 'Juliett', k: 'Kilo', l: 'Lima', m: 'Mike',
  n: 'November', o: 'Oscar', p: 'Papa', q: 'Quebec', r: 'Romeo', s: 'Sierra', t: 'Tango', u: 'Uniform', v: 'Victor', w: 'Whiskey', x: 'X-ray', y: 'Yankee', z: 'Zulu',
  '0': 'Zero', '1': 'One', '2': 'Two', '3': 'Tree', '4': 'Four', '5': 'Fife', '6': 'Six', '7': 'Seven', '8': 'Eight', '9': 'Niner',
};

const BELT: Record<string, string> = { white: '#eef3f7', grey: '#9aa3ab', yellow: '#f2d14b', orange: '#f29a3a', green: '#3fae5a', blue: '#2f6fd6', purple: '#7b47c9', brown: '#7a4a2a', black: '#16181b' };

const CHOP = ['flat', 'light', 'moderate', 'rough'];

function Compass({ from, heading }: { from: number; heading?: number }) {
  const arrow = (deg: number, len: number) => {
    const r = ((deg - 90) * Math.PI) / 180;
    return { x: 60 + len * Math.cos(r), y: 60 + len * Math.sin(r) };
  };
  const blowTo = (from + 180) % 360;
  const tail = arrow(from, 44);
  const tip = arrow(blowTo, 30);
  const go = heading !== undefined ? arrow(heading, 40) : null;
  return (
    <svg viewBox="0 0 120 120" className="n-compass" aria-hidden="true">
      <circle cx="60" cy="60" r="50" className="n-dial" />
      {['N', 'E', 'S', 'W'].map((d, i) => {
        const p = arrow(i * 90, 41);
        return (
          <text key={d} x={p.x} y={p.y + 4} className="m-tick mid">
            {d}
          </text>
        );
      })}
      <line x1={tail.x} y1={tail.y} x2={tip.x} y2={tip.y} className="n-wind" markerEnd="url(#n-head)" />
      {go && <line x1="60" y1="60" x2={go.x} y2={go.y} className="n-go" />}
      <defs>
        <marker id="n-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#7cc4ff" />
        </marker>
      </defs>
    </svg>
  );
}

function Flashy({ items }: { items: string[] }) {
  return (
    <div className="m-chips">
      {items.map((item, i) => (
        <span key={i} style={rise(i)}>
          {item}
        </span>
      ))}
    </div>
  );
}

function Opord({ v }: { v: R }) {
  const parts: Array<[string, string]> = [
    ['Situation', 'situation'],
    ['Mission', 'mission'],
    ['Execution', 'execution'],
    ['Sustainment', 'sustainment'],
    ['Command and signal', 'command'],
  ];
  const [open, setOpen] = useState(1);
  return (
    <ol className="n-opord">
      {parts.map(([name, key], i) =>
        has(v[key]) ? (
          <li key={key} className={open === i ? 'open' : ''} style={rise(i)}>
            <button type="button" onClick={() => setOpen(open === i ? -1 : i)}>
              <b>{i + 1}.</b> {name}
            </button>
            {open === i && <p>{str(v[key])}</p>}
          </li>
        ) : null,
      )}
    </ol>
  );
}

export function NicheCard({ visual }: { visual: MoreVisual }): ReactNode {
  const v = visual as R;
  switch (visual.type) {
    case 'fuelclock': {
      const hours = list<R>(v.hours);
      const target = (v.target ?? {}) as R;
      const unit = str(v.fluidUnit) || 'oz';
      const sums = { carbs: 0, fluid: 0, sodium: 0 };
      hours.forEach((h) => {
        sums.carbs += num(h.carbs);
        sums.fluid += num(h.fluid);
        sums.sodium += num(h.sodium);
      });
      const cols: Array<[keyof typeof sums, string, string]> = [
        ['carbs', 'g carbs', '#ffb454'],
        ['fluid', `${unit} fluid`, '#7cc4ff'],
        ['sodium', 'mg sodium', '#56f0a8'],
      ];
      return (
        <div className="n-fuel">
          {hours.map((h, i) => (
            <div key={i} className="n-fuel-row" style={rise(i)}>
              <span>{str(h.hour)}</span>
              {cols.map(([key, , tone]) => {
                const goal = num(target[key]);
                const got = num(h[key]);
                return (
                  <span key={key} className="n-fuel-cell" title={`${got}`}>
                    <Bar value={goal ? pct(got, goal) : got ? 100 : 0} tone={tone} />
                    <small className={goal && got < goal * 0.8 ? 'bad' : ''}>{has(h[key]) ? got : '\u2013'}</small>
                  </span>
                );
              })}
              {has(h.note) && <em>{str(h.note)}</em>}
            </div>
          ))}
          <p className="m-total">
            {cols.map(([key, name]) => `${Math.round(sums[key]).toLocaleString()} ${name}`).join(' · ')}
          </p>
          {has(target.carbs) && <p className="m-sub">Per hour target: {[has(target.carbs) ? `${num(target.carbs)} g carbs` : '', has(target.fluid) ? `${num(target.fluid)} ${unit}` : '', has(target.sodium) ? `${num(target.sodium)} mg sodium` : ''].filter(Boolean).join(', ')}</p>}
        </div>
      );
    }
    case 'sweatrate': {
      const kg = v.unit === 'kg';
      const lost = num(v.before) - num(v.after);
      const fluid = lost * (kg ? 1000 : 16) + num(v.drank);
      const perHour = fluid / (num(v.minutes) / 60);
      const share = (lost / num(v.before)) * 100;
      const fu = kg ? 'ml' : 'oz';
      return (
        <div className="n-sweat">
          <div className="n-big">
            <b>{Math.round(perHour).toLocaleString()}</b>
            <span>{fu} an hour</span>
          </div>
          <p className="m-sub">
            Lost {round1(lost)} {kg ? 'kg' : 'lb'}
            {has(v.drank) ? `, drank ${num(v.drank)} ${fu}` : ''} over {num(v.minutes)} min{has(v.conditions) ? `, ${str(v.conditions)}` : ''}.
          </p>
          <div className="n-meter">
            <Bar value={pct(share, 4)} tone={share > 2 ? '#ff7676' : share > 1 ? '#ffb454' : '#56f0a8'} />
            <small className={share > 2 ? 'bad' : ''}>{round1(share)}% of body weight{share > 2 ? ', past the 2% where performance drops' : ''}</small>
          </div>
          {!kg && perHour > 0 && <p className="m-sub">About {round1(perHour / 20)} of a 20 oz bottle an hour to match it.</p>}
        </div>
      );
    }
    case 'openwater': {
      const f = v.unit === 'c' ? num(v.water) * 1.8 + 32 : num(v.water);
      const rule = f <= 76.1 ? ['Wetsuit legal', 'good'] : f <= 83.8 ? ['Wetsuit allowed, no awards', ''] : ['No wetsuits', 'bad'];
      const u = v.unit === 'c' ? '°C' : '°F';
      const chop = CHOP.indexOf(str(v.chop));
      return (
        <div className="n-water">
          <div className="n-water-head">
            <div className="n-big">
              <b>
                {round1(num(v.water))}
                {u}
              </b>
              <span>water{has(v.air) ? ` · air ${round1(num(v.air))}${u}` : ''}</span>
            </div>
            <span className={`n-tag ${rule[1]}`}>{rule[0]}</span>
          </div>
          {has(v.place) && <p className="m-sub">{str(v.place)} · IRONMAN age-group rule</p>}
          {chop >= 0 && (
            <div className="n-chop">
              {CHOP.map((c, i) => (
                <i key={c} className={i <= chop ? 'on' : ''} />
              ))}
              <span>{str(v.chop)} chop</span>
            </div>
          )}
          {(has(v.wind) || has(v.current)) && <p className="m-sub">{[has(v.wind) ? `Wind ${str(v.wind)}` : '', has(v.current) ? `Current ${str(v.current)}` : ''].filter(Boolean).join(' · ')}</p>}
          {list<string>(v.sights).length > 0 && (
            <>
              <p className="m-total">Sight on</p>
              <Flashy items={list<string>(v.sights)} />
            </>
          )}
        </div>
      );
    }
    case 'cutoffs': {
      const legs = list<R>(v.legs);
      return (
        <div className="n-cut">
          {has(v.race) && <p className="m-sub">{str(v.race)}</p>}
          {legs.map((leg, i) => {
            const buffer = has(leg.projected) ? toMin(str(leg.cutoff)) - toMin(str(leg.projected)) : null;
            const tone = buffer === null ? '' : buffer < 0 ? 'bad' : buffer < 30 ? 'warn' : 'good';
            return (
              <div key={i} className="n-cut-row" style={rise(i)}>
                <span>{str(leg.leg)}</span>
                <span className="n-cut-times">
                  {has(leg.projected) && <small>you {ampm(str(leg.projected))}</small>}
                  <small>cutoff {ampm(str(leg.cutoff))}</small>
                </span>
                <b className={tone}>{buffer === null ? '' : buffer < 0 ? `${-buffer} min late` : `${Math.floor(buffer / 60) ? `${Math.floor(buffer / 60)} h ` : ''}${buffer % 60} min spare`}</b>
              </div>
            );
          })}
        </div>
      );
    }
    case 'paceband': {
      const distance = num(v.distance);
      const pace = num(v.pace);
      const start = num(v.start);
      const unit = str(v.unit) || 'mi';
      const step = Math.max(1, Math.ceil(distance / 40));
      const marks: number[] = [];
      for (let d = step; d < distance; d += step) marks.push(d);
      marks.push(distance);
      return (
        <div className="n-band">
          <div className="n-band-head">
            <b>{clock(pace)}</b>
            <span>
              per {unit}
              {has(v.race) ? ` · ${str(v.race)}` : ''}
            </span>
          </div>
          <div className="n-band-strip">
            {marks.map((d, i) => (
              <span key={d} style={rise(i, 0.05)}>
                <small>{Number.isInteger(d) ? d : round1(d)}</small>
                <b>{clock(start + pace * d)}</b>
              </span>
            ))}
          </div>
          <p className="m-total">Finish {clock(start + pace * distance)}</p>
        </div>
      );
    }
    case 'poolset': {
      const sets = list<R>(v.sets);
      const pool = str(v.pool) || '25y';
      const u = pool.endsWith('y') ? 'yd' : 'm';
      const total = sets.reduce((s, set) => s + num(set.reps) * num(set.distance), 0);
      let last = '';
      return (
        <div className="n-pool">
          {sets.map((set, i) => {
            const part = str(set.part);
            const head = part && part !== last ? part : '';
            if (part) last = part;
            return (
              <div key={i} style={rise(i)}>
                {head && <p className="m-total">{head}</p>}
                <div className="n-pool-row">
                  <b>
                    {num(set.reps) > 1 ? `${num(set.reps)} × ` : ''}
                    {num(set.distance)}
                  </b>
                  <span>{str(set.stroke)}</span>
                  {has(set.sendoff) && <i>@ {str(set.sendoff)}</i>}
                  {has(set.note) && <small>{str(set.note)}</small>}
                </div>
              </div>
            );
          })}
          <p className="m-sub">
            {total.toLocaleString()} {u} total · {pool} pool · {Math.round(total / (pool === '50m' ? 50 : 25))} lengths
          </p>
        </div>
      );
    }
    case 'css': {
      const u = str(v.unit) || 'yd';
      const per = cssPer100(num(v.t400), num(v.t200));
      const ironman = u === 'yd' ? 4224 : 3862;
      const zones: Array<[string, number, string]> = [
        ['Easy and drills', per + 12, '#3f7fd0'],
        ['Endurance, race pace', per + 6, '#56f0a8'],
        ['Threshold', per, '#ffb454'],
        ['Speed', per - 4, '#ff7676'],
      ];
      return (
        <div className="n-css">
          <div className="n-big">
            <b>{clock(per)}</b>
            <span>per 100 {u} at threshold</span>
          </div>
          <p className="m-sub">
            From 400 in {clock(num(v.t400))} and 200 in {clock(num(v.t200))}.
          </p>
          <ul className="n-zones">
            {zones.map(([name, sec, tone], i) => (
              <li key={name} style={rise(i)}>
                <i style={{ background: tone }} />
                <span>{name}</span>
                <b>{clock(sec)}</b>
              </li>
            ))}
          </ul>
          <p className="m-total">2.4 mi at race pace: {clock(((per + 6) * ironman) / 100)}</p>
        </div>
      );
    }
    case 'formcurve': {
      const days = list<R>(v.days);
      const hi = Math.max(...days.map((d) => Math.max(num(d.fitness), num(d.fatigue))), 1);
      const forms = days.map((d) => num(d.fitness) - num(d.fatigue));
      const lim = Math.max(...forms.map(Math.abs), 10);
      const x = (i: number) => (i / (days.length - 1)) * 300;
      const y = (val: number) => 70 - (val / hi) * 66;
      const path = (key: string) => days.map((d, i) => `${i ? 'L' : 'M'}${x(i)},${y(num(d[key]))}`).join(' ');
      const now = forms[forms.length - 1];
      const band = now > 5 ? ['Fresh', 'good'] : now >= -10 ? ['Neutral', ''] : now >= -30 ? ['Building', 'warn'] : ['Deep fatigue', 'bad'];
      return (
        <div className="n-form">
          <div className="n-big">
            <b className={band[1]}>{now > 0 ? `+${Math.round(now)}` : Math.round(now)}</b>
            <span>form today · {band[0]}</span>
          </div>
          <svg viewBox="0 0 300 110" preserveAspectRatio="none" className="n-form-svg" aria-hidden="true">
            {forms.map((f, i) => (
              <rect key={i} x={x(i) - 1} width="2" y={f >= 0 ? 92 - (f / lim) * 16 : 92} height={Math.max(0.5, (Math.abs(f) / lim) * 16)} fill={f >= 0 ? '#56f0a8' : '#ffb454'} opacity="0.7" />
            ))}
            <path d={path('fitness')} className="n-fit" />
            <path d={path('fatigue')} className="n-fat" />
          </svg>
          <p className="m-sub">
            <span className="n-key fit" /> fitness {Math.round(num(days[days.length - 1].fitness))} <span className="n-key fat" /> fatigue {Math.round(num(days[days.length - 1].fatigue))}
            {has(v.race) ? ` · race ${str(v.race)}` : ''}
          </p>
        </div>
      );
    }
    case 'wind': {
      const from = num(v.from);
      const unit = str(v.unit) || 'mph';
      const parts = has(v.heading) ? windParts(from, num(v.heading), num(v.speed)) : null;
      return (
        <div className="n-windcard">
          <Compass from={from} heading={has(v.heading) ? num(v.heading) : undefined} />
          <div>
            <div className="n-big">
              <b>{round1(num(v.speed))}</b>
              <span>
                {unit} from the {compassName(from)}
                {has(v.gust) ? `, gusts ${num(v.gust)}` : ''}
              </span>
            </div>
            {parts && (
              <ul className="n-zones">
                <li>
                  <i style={{ background: parts.head > 0 ? '#ff7676' : '#56f0a8' }} />
                  <span>{parts.head > 0 ? 'Headwind' : 'Tailwind'}</span>
                  <b>
                    {Math.abs(parts.head)} {unit}
                  </b>
                </li>
                <li>
                  <i style={{ background: '#ffb454' }} />
                  <span>Crosswind from the {parts.side}</span>
                  <b>
                    {parts.cross} {unit}
                  </b>
                </li>
              </ul>
            )}
            {has(v.route) && <p className="m-sub">{str(v.route)}{has(v.heading) ? `, heading ${compassName(num(v.heading))}` : ''}</p>}
          </div>
        </div>
      );
    }
    case 'caffeine': {
      const doses = list<R>(v.doses).map((d) => ({ at: str(d.at), mg: num(d.mg), label: str(d.label) }));
      const half = has(v.half) ? num(v.half) : 5;
      const first = Math.min(...doses.map((d) => toMin(d.at)));
      let bed = toMin(str(v.bed));
      if (bed <= first) bed += 1440;
      const end = bed + 60;
      const samples = Array.from({ length: 61 }, (_, i) => first + ((end - first) * i) / 60);
      const levels = samples.map((m) => caffeineAt(doses, m, half));
      const top = Math.max(...levels, 1);
      const atBed = Math.round(caffeineAt(doses, bed, half));
      const px = (m: number) => ((m - first) / (end - first)) * 300;
      return (
        <div className="n-caf">
          <div className="n-big">
            <b className={atBed >= 100 ? 'bad' : atBed >= 50 ? 'warn' : 'good'}>{atBed} mg</b>
            <span>still in you at bed, {ampm(str(v.bed))}</span>
          </div>
          <svg viewBox="0 0 300 80" preserveAspectRatio="none" className="n-caf-svg" aria-hidden="true">
            <path d={`M0,80 ${levels.map((l, i) => `L${px(samples[i])},${80 - (l / top) * 74}`).join(' ')} L300,80 Z`} className="n-caf-area" />
            <line x1={px(bed)} x2={px(bed)} y1="0" y2="80" className="n-bedline" />
          </svg>
          <p className="m-sub">
            {doses.map((d) => `${d.mg} mg at ${ampm(d.at)}${d.label ? ` (${d.label})` : ''}`).join(' · ')} · half-life {half} h
          </p>
        </div>
      );
    }
    case 'rounds': {
      const rounds = list<R>(v.rounds);
      const you = rounds.reduce((s, r) => s + num(r.you), 0);
      const them = rounds.reduce((s, r) => s + num(r.them), 0);
      const youName = str(v.you) || 'You';
      const themName = str(v.them) || 'Partner';
      return (
        <div className="n-rounds">
          <div className="n-rounds-head">
            <span>{youName}</span>
            <b className={you > them ? 'good' : you < them ? 'bad' : ''}>
              {you} – {them}
            </b>
            <span>{themName}</span>
          </div>
          {rounds.map((r, i) => (
            <div key={i} className="n-round" style={rise(i)}>
              <b className={num(r.you) > num(r.them) ? 'good' : ''}>{num(r.you)}</b>
              <span>
                R{i + 1}
                {has(r.note) ? ` · ${str(r.note)}` : ''}
              </span>
              <b className={num(r.them) > num(r.you) ? 'good' : ''}>{num(r.them)}</b>
            </div>
          ))}
          <p className="m-sub">
            {has(v.sport) ? `${str(v.sport)} · ` : ''}10-point must · {you === them ? 'Draw' : `${you > them ? youName : themName} by ${Math.abs(you - them)}`}
          </p>
        </div>
      );
    }
    case 'belt': {
      const color = BELT[str(v.belt)];
      const stripes = Math.round(num(v.stripes));
      const tab = v.belt === 'black' ? '#c8102e' : '#16181b';
      return (
        <div className="n-belt">
          <div className="n-belt-bar" style={{ background: color }}>
            <span className="n-belt-tab" style={{ background: tab }}>
              {Array.from({ length: stripes }, (_, i) => (
                <i key={i} style={rise(i, 0.4)} />
              ))}
            </span>
          </div>
          <p className="m-total">
            {str(v.belt)} belt{stripes ? `, ${stripes} stripe${stripes > 1 ? 's' : ''}` : ''}
            {has(v.art) ? ` · ${str(v.art)}` : ''}
          </p>
          {has(v.hours) && (
            <div className="n-meter">
              {has(v.next) && <Bar value={pct(num(v.hours), num(v.next))} />}
              <small>
                {num(v.hours)} mat hours{has(v.next) ? ` of about ${num(v.next)} for the next step` : ''}
                {has(v.since) ? ` · since ${str(v.since)}` : ''}
              </small>
            </div>
          )}
          {list<string>(v.working).length > 0 && (
            <>
              <p className="m-sub">Working on</p>
              <Flashy items={list<string>(v.working)} />
            </>
          )}
        </div>
      );
    }
    case 'exposure': {
      const ev = ev100(num(v.aperture), str(v.shutter), num(v.iso));
      const scene = ev === null ? '' : EV_SCENES.find(([min]) => ev >= min)?.[1] ?? '';
      const m = /^\s*1\s*\/\s*(\d+)/.exec(str(v.shutter));
      const denom = m ? Number(m[1]) : 0;
      const motion = denom >= 1000 ? 'freezes fast action' : denom >= 250 ? 'freezes people moving' : denom >= 60 ? 'fine handheld, blurs fast motion' : 'tripod or motion blur';
      return (
        <div className="n-exp">
          <div className="n-exp-row">
            {[
              ['f/', String(num(v.aperture))],
              ['', str(v.shutter)],
              ['ISO ', num(v.iso).toLocaleString()],
            ].map(([pre, val], i) => (
              <span key={i} style={rise(i)}>
                <b>
                  {pre}
                  {val}
                </b>
                <small>{['aperture', 'shutter', 'sensitivity'][i]}</small>
              </span>
            ))}
          </div>
          {ev !== null && (
            <p className="m-total">
              EV {ev} · light like {scene}
            </p>
          )}
          <p className="m-sub">
            {[has(v.lens) ? str(v.lens) : '', has(v.scene) ? str(v.scene) : '', m ? `Shutter ${motion}` : ''].filter(Boolean).join(' · ')}
          </p>
        </div>
      );
    }
    case 'golden': {
      const keys: Array<[string, string]> = [
        ['blueAm', 'Blue hour'],
        ['sunrise', 'Sunrise'],
        ['goldenAm', 'Golden hour ends'],
        ['goldenPm', 'Golden hour starts'],
        ['sunset', 'Sunset'],
        ['bluePm', 'Blue hour ends'],
      ];
      const at = (key: string) => (has(v[key]) ? (toMin(str(v[key])) / 1440) * 100 : null);
      const band = (a: string, b: string, cls: string) => {
        const x = at(a);
        const y = at(b);
        return x !== null && y !== null && y > x ? <i className={cls} style={{ left: `${x}%`, width: `${y - x}%` }} /> : null;
      };
      const length = toMin(str(v.sunset)) - toMin(str(v.sunrise));
      return (
        <div className="n-light">
          <div className="n-light-bar">
            {band('sunrise', 'sunset', 'day')}
            {band('blueAm', 'sunrise', 'blue')}
            {band('sunset', 'bluePm', 'blue')}
            {band('sunrise', 'goldenAm', 'gold')}
            {band('goldenPm', 'sunset', 'gold')}
          </div>
          <div className="n-light-ticks">
            <small>12 AM</small>
            <small>6 AM</small>
            <small>Noon</small>
            <small>6 PM</small>
            <small>12 AM</small>
          </div>
          <ul className="n-zones">
            {keys
              .filter(([key]) => has(v[key]))
              .map(([key, name], i) => (
                <li key={key} style={rise(i)}>
                  <i style={{ background: key.startsWith('blue') ? '#3f7fd0' : key.startsWith('golden') ? '#ffb454' : '#f5e86a' }} />
                  <span>{name}</span>
                  <b>{ampm(str(v[key]))}</b>
                </li>
              ))}
          </ul>
          <p className="m-sub">
            {[str(v.place), str(v.date), length > 0 ? `${Math.floor(length / 60)} h ${length % 60} min of daylight` : ''].filter(Boolean).join(' · ')}
          </p>
        </div>
      );
    }
    case 'shotlist': {
      const shots = list<R>(v.shots);
      const done = shots.filter((s) => s.done === true).length;
      const mustLeft = shots.filter((s) => s.must === true && s.done !== true).length;
      return (
        <div className="n-shots">
          <p className="m-sub">
            {has(v.client) ? `${str(v.client)} · ` : ''}
            {done} of {shots.length} shot{mustLeft ? ` · ${mustLeft} must-have left` : ''}
          </p>
          <Bar value={pct(done, shots.length)} tone="#56f0a8" />
          <ul className="m-checks">
            {shots.map((s, i) => (
              <li key={i} className={s.done === true ? 'done' : ''} style={rise(i)}>
                <i />
                <span className="n-shot">
                  {s.must === true && <b className="n-star">★</b>}
                  {str(s.shot)}
                </span>
                {has(s.lens) && <small className="n-lens">{str(s.lens)}</small>}
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 'accountability': {
      const items = list<R>(v.items);
      const assigned = num(v.assigned);
      const counted = items.reduce((s, i) => s + num(i.count), 0);
      const gap = assigned - counted;
      return (
        <div className="n-acct">
          <div className="n-big">
            <b className={gap === 0 ? 'good' : 'bad'}>{gap === 0 ? 'All accounted for' : gap > 0 ? `${gap} unaccounted` : `${-gap} over count`}</b>
            <span>
              {counted} of {assigned} assigned{has(v.unit) ? ` · ${str(v.unit)}` : ''}
              {has(v.time) ? ` · ${str(v.time)}` : ''}
            </span>
          </div>
          {items.map((item, i) => (
            <div key={i} className="m-bar-row" style={rise(i)}>
              <span>
                {str(item.label)}
                {list<string>(item.names).length > 0 && <small>{list<string>(item.names).join(', ')}</small>}
              </span>
              <Bar value={pct(num(item.count), assigned)} />
              <b>{num(item.count)}</b>
            </div>
          ))}
        </div>
      );
    }
    case 'opord':
      return <Opord v={v} />;
    case 'landnav': {
      const legs = list<R>(v.legs);
      const mils = v.mils === true;
      const pace = has(v.pace) ? num(v.pace) : 64;
      let x = 0;
      let y = 0;
      const pts = [[0, 0]];
      legs.forEach((leg) => {
        const deg = mils ? (num(leg.azimuth) * 360) / 6400 : num(leg.azimuth);
        const r = (deg * Math.PI) / 180;
        x += num(leg.meters) * Math.sin(r);
        y -= num(leg.meters) * Math.cos(r);
        pts.push([x, y]);
      });
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 1);
      const sx = (px: number) => 10 + ((px - Math.min(...xs)) / span) * 100;
      const sy = (py: number) => 10 + ((py - Math.min(...ys)) / span) * 100;
      const total = legs.reduce((s, l) => s + num(l.meters), 0);
      return (
        <div className="n-nav">
          <svg viewBox="0 0 120 120" className="n-nav-svg" aria-hidden="true">
            <polyline points={pts.map((p) => `${sx(p[0])},${sy(p[1])}`).join(' ')} className="n-nav-line" />
            {pts.map((p, i) => (
              <circle key={i} cx={sx(p[0])} cy={sy(p[1])} r={i === 0 ? 3.5 : 2.5} className={i === 0 ? 'n-nav-start' : 'n-nav-pt'} />
            ))}
          </svg>
          <div className="n-nav-legs">
            {legs.map((leg, i) => {
              const az = num(leg.azimuth);
              const back = mils ? (az + 3200) % 6400 : (az + 180) % 360;
              return (
                <div key={i} className="n-nav-leg" style={rise(i)}>
                  <b>
                    {str(leg.from) || (i ? str(legs[i - 1].to) : 'Start')} → {str(leg.to)}
                  </b>
                  <span>
                    {Math.round(az)}
                    {mils ? ' mils' : '°'} · {num(leg.meters).toLocaleString()} m · {Math.round((num(leg.meters) / 100) * pace)} paces
                  </span>
                  <small>
                    back {Math.round(back)}
                    {mils ? ' mils' : '°'}
                    {has(leg.note) ? ` · ${str(leg.note)}` : ''}
                  </small>
                </div>
              );
            })}
            <p className="m-total">
              {total.toLocaleString()} m · {pace} paces per 100 m
            </p>
          </div>
        </div>
      );
    }
    case 'phonetic': {
      const chars = [...str(v.text)];
      return (
        <div className="n-phon">
          {chars.map((c, i) => {
            const word = NATO[c.toLowerCase()];
            if (c === ' ') return <span key={i} className="n-phon-gap" />;
            return (
              <span key={i} className="n-phon-tile" style={rise(i, 0.05)}>
                <b>{c.toUpperCase()}</b>
                <small>{word ?? c}</small>
              </span>
            );
          })}
        </div>
      );
    }
    case 'grades': {
      const items = list<R>(v.items).map((i) => ({ label: str(i.label), weight: num(i.weight), score: typeof i.score === 'number' ? i.score : undefined }));
      const target = has(v.target) ? num(v.target) : undefined;
      const g = gradeMath(items, target);
      const verdict =
        g.need === null ? '' : g.need > 100 ? `${target} is out of reach` : g.need <= 0 ? `${target} is locked in` : `Need ${g.need} average on what's left for ${target}`;
      return (
        <div className="n-grades">
          <div className="n-big">
            <b>{g.now === null ? '\u2013' : g.now}</b>
            <span>average so far{has(v.course) ? ` · ${str(v.course)}` : ''}</span>
          </div>
          {verdict && <p className={`m-total ${g.need !== null && g.need > 100 ? 'bad' : g.need !== null && g.need > 90 ? 'warn' : ''}`}>{verdict}</p>}
          {items.map((item, i) => (
            <div key={i} className="m-bar-row" style={rise(i)}>
              <span>
                {item.label}
                <small>{round1(pct(item.weight, g.total))}% of grade</small>
              </span>
              {item.score === undefined ? <span className="n-left">to come</span> : <Bar value={Math.min(100, item.score)} tone={item.score >= 90 ? '#56f0a8' : item.score >= 70 ? '#7cc4ff' : '#ff7676'} />}
              <b>{item.score === undefined ? '' : round1(item.score)}</b>
            </div>
          ))}
        </div>
      );
    }
    default:
      return null;
  }
}
