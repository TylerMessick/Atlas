/**
 * Seventy more kinds of graphic: fifty general ones and twenty niche ones. Each is described by a small spec, and one
 * checker cleans the brain's JSON against it: text is clipped, numbers must be
 * real numbers, lists are capped, and anything not in the spec is dropped. A
 * graphic missing what it needs is not drawn. Cleaning is idempotent, so a kept
 * graphic read back from storage comes out the same.
 */

type Spec =
  | { k: 't'; max: number }
  | { k: 'n'; min?: number; max?: number }
  | { k: 'b' }
  | { k: 'e'; of: readonly string[] }
  | { k: 'day' }
  | { k: 'hm' }
  | { k: 'a'; of: Spec; max: number }
  | { k: 'o'; fields: Record<string, Spec>; need?: string[] };

const t = (max: number): Spec => ({ k: 't', max });
const n = (min?: number, max?: number): Spec => ({ k: 'n', min, max });
const b: Spec = { k: 'b' };
const e = (...of: string[]): Spec => ({ k: 'e', of });
const day: Spec = { k: 'day' };
const hm: Spec = { k: 'hm' };
const a = (of: Spec, max: number): Spec => ({ k: 'a', of, max });
const o = (fields: Record<string, Spec>, need: string[] = []): Spec => ({ k: 'o', fields, need });

interface Kind {
  /** Default title when the brain gives none. */
  name: string;
  fields: Record<string, Spec>;
  /** Fields that must be present after cleaning; for a list, at least `least` entries. */
  need: Array<[string, number?]>;
}

const label = t(40);
const LV = o({ label, value: n() }, ['label', 'value']);

export const MORE = {
  rings: { name: 'Rings', fields: { rings: a(o({ label, value: n(0), target: n(0), unit: t(10) }, ['label', 'value', 'target']), 4) }, need: [['rings', 1]] },
  gauge: { name: 'Gauge', fields: { value: n(), min: n(), max: n(), unit: t(10), label: t(60), good: e('high', 'low') }, need: [['value'], ['min'], ['max']] },
  donut: { name: 'Breakdown', fields: { parts: a(o({ label, value: n(0) }, ['label', 'value']), 8), unit: t(10), center: t(16) }, need: [['parts', 2]] },
  heatmap: { name: 'Heatmap', fields: { days: a(o({ date: day, value: n(0) }, ['date', 'value']), 140), unit: t(10) }, need: [['days', 1]] },
  splits: { name: 'Splits', fields: { splits: a(o({ label: t(16), time: t(12), pace: t(12), seconds: n(0) }, ['label', 'seconds']), 40), unit: t(12) }, need: [['splits', 2]] },
  zones: { name: 'Time in zones', fields: { zones: a(o({ label: t(30), minutes: n(0) }, ['label', 'minutes']), 6) }, need: [['zones', 2]] },
  forecast: { name: 'Forecast', fields: { place: t(40), periods: a(o({ label: t(14), temp: n(), high: n(), low: n(), sky: e('sun', 'partly', 'cloud', 'rain', 'storm', 'snow', 'fog', 'wind', 'night'), rain: n(0, 100) }, ['label', 'sky']), 8), unit: t(4) }, need: [['periods', 2]] },
  countdown: { name: 'Countdown', fields: { date: day, time: hm, label: t(60), note: t(120) }, need: [['date']] },
  agenda: { name: 'Agenda', fields: { day: t(30), blocks: a(o({ start: hm, end: hm, label: t(60), kind: e('class', 'train', 'study', 'meal', 'sleep', 'free', 'duty', 'other') }, ['start', 'end', 'label']), 18) }, need: [['blocks', 1]] },
  week: { name: 'Week', fields: { days: a(o({ day: t(12), items: a(t(50), 6) }, ['day']), 7) }, need: [['days', 2]] },
  kanban: { name: 'Board', fields: { columns: a(o({ name: t(24), items: a(t(60), 8) }, ['name']), 4) }, need: [['columns', 2]] },
  matrix: { name: 'Priorities', fields: { now: a(t(60), 5), plan: a(t(60), 5), hand: a(t(60), 5), drop: a(t(60), 5) }, need: [] },
  steps: { name: 'Steps', fields: { steps: a(o({ title: t(70), detail: t(160) }, ['title']), 12) }, need: [['steps', 2]] },
  scoreboard: { name: 'Score', fields: { home: o({ name: t(24), score: n(0) }, ['name', 'score']), away: o({ name: t(24), score: n(0) }, ['name', 'score']), status: t(40) }, need: [['home'], ['away']] },
  leaderboard: { name: 'Leaderboard', fields: { rows: a(o({ name: t(40), value: t(16), note: t(40), you: b }, ['name', 'value']), 15) }, need: [['rows', 2]] },
  versus: { name: 'Head to head', fields: { a: t(24), b: t(24), rows: a(o({ label: t(28), a: n(), b: n(), lower: b, shownA: t(14), shownB: t(14) }, ['label', 'a', 'b']), 8) }, need: [['a'], ['b'], ['rows', 1]] },
  radar: { name: 'Profile', fields: { axes: a(o({ label: t(20), value: n(0) }, ['label', 'value']), 8), max: n(0) }, need: [['axes', 3]] },
  scatter: { name: 'Scatter', fields: { x: t(24), y: t(24), points: a(o({ x: n(), y: n(), label: t(16) }, ['x', 'y']), 80) }, need: [['points', 2]] },
  funnel: { name: 'Funnel', fields: { stages: a(LV, 7), unit: t(10) }, need: [['stages', 2]] },
  waterfall: { name: 'Running total', fields: { start: LV, changes: a(LV, 10), unit: t(10), end: t(30) }, need: [['start'], ['changes', 1]] },
  kpis: { name: 'Numbers', fields: { items: a(o({ label: t(24), shown: t(14), delta: t(14), good: b, trend: a(n(), 30) }, ['label', 'shown']), 6) }, need: [['items', 1]] },
  metric: { name: 'Metric', fields: { shown: t(16), label: t(60), delta: t(20), good: b, context: t(140) }, need: [['shown'], ['label']] },
  quote: { name: 'Quote', fields: { text: t(400), by: t(60), source: t(80) }, need: [['text']] },
  term: { name: 'Term', fields: { word: t(50), kind: t(20), meaning: t(240), example: t(200), related: a(t(30), 6) }, need: [['word'], ['meaning']] },
  phrase: { name: 'Phrase', fields: { text: t(160), lang: t(20), say: t(160), means: t(200), note: t(160) }, need: [['text'], ['means']] },
  formula: { name: 'Formula', fields: { expr: t(120), where: a(o({ sym: t(12), meaning: t(80) }, ['sym', 'meaning']), 8), note: t(160) }, need: [['expr']] },
  code: { name: 'Code', fields: { lang: t(16), code: t(1600), note: t(160) }, need: [['code']] },
  route: { name: 'Route', fields: { stops: a(o({ name: t(40), detail: t(80), leg: t(24) }, ['name']), 10) }, need: [['stops', 2]] },
  recipe: { name: 'Recipe', fields: { serves: t(16), time: t(16), kcal: n(0), protein: n(0), ingredients: a(t(60), 14), steps: a(t(160), 10) }, need: [['ingredients', 1]] },
  meals: { name: 'Meal plan', fields: { meals: a(o({ name: t(20), items: t(120), kcal: n(0), protein: n(0) }, ['name', 'items']), 6), targetKcal: n(0), targetProtein: n(0) }, need: [['meals', 1]] },
  workout: { name: 'Workout', fields: { exercises: a(o({ name: t(40), sets: n(0), reps: t(12), load: t(16), rest: t(12) }, ['name']), 14), focus: t(60) }, need: [['exercises', 1]] },
  intervals: { name: 'Session', fields: { blocks: a(o({ label: t(30), minutes: n(0), effort: n(1, 5) }, ['label', 'minutes', 'effort']), 24), sport: t(20) }, need: [['blocks', 1]] },
  raceplan: { name: 'Race plan', fields: { legs: a(o({ leg: t(20), distance: t(16), target: t(16), pace: t(20), note: t(80) }, ['leg']), 7), total: t(16), race: t(60) }, need: [['legs', 1]] },
  pace: { name: 'Pace', fields: { distance: t(20), time: t(16), pace: t(16), speed: t(16), predictions: a(o({ label: t(20), time: t(16) }, ['label', 'time']), 6) }, need: [['pace']] },
  budget: { name: 'Budget', fields: { items: a(o({ label, spent: n(0), limit: n(0) }, ['label', 'spent', 'limit']), 8), unit: t(6) }, need: [['items', 1]] },
  habits: { name: 'Habits', fields: { labels: a(t(4), 7), habits: a(o({ name: t(30), days: a(b, 7) }, ['name']), 8) }, need: [['habits', 1]] },
  ratings: { name: 'Ratings', fields: { items: a(o({ label: t(36), score: n(0), note: t(60) }, ['label', 'score']), 8), max: n(1) }, need: [['items', 1]] },
  decision: { name: 'Decision', fields: { options: a(t(24), 4), criteria: a(o({ name: t(28), weight: n(0, 10), scores: a(n(0, 10), 4) }, ['name', 'weight', 'scores']), 8) }, need: [['options', 2], ['criteria', 1]] },
  outline: { name: 'Outline', fields: { nodes: a(o({ text: t(90), level: n(0, 3) }, ['text']), 30) }, need: [['nodes', 2]] },
  flow: { name: 'Flow', fields: { steps: a(o({ label: t(40), note: t(80) }, ['label']), 8) }, need: [['steps', 2]] },
  cycle: { name: 'Cycle', fields: { center: t(24), stages: a(t(28), 8) }, need: [['stages', 3]] },
  eras: { name: 'Eras', fields: { spans: a(o({ label: t(40), from: n(), to: n(), note: t(60) }, ['label', 'from', 'to']), 10) }, need: [['spans', 1]] },
  profile: { name: 'Profile', fields: { name: t(60), role: t(80), years: t(30), q: t(80), facts: a(t(120), 6) }, need: [['name']] },
  source: { name: 'Source', fields: { work: t(100), author: t(60), year: t(12), points: a(t(160), 6) }, need: [['work']] },
  spectrum: { name: 'Spectrum', fields: { left: t(24), right: t(24), items: a(o({ label: t(30), at: n(0, 100) }, ['label', 'at']), 8) }, need: [['left'], ['right'], ['items', 1]] },
  venn: { name: 'Overlap', fields: { a: t(24), b: t(24), onlyA: a(t(40), 5), both: a(t(40), 5), onlyB: a(t(40), 5) }, need: [['a'], ['b']] },
  place: { name: 'Place', fields: { name: t(60), region: t(60), q: t(80), facts: a(o({ label: t(20), value: t(40) }, ['label', 'value']), 6) }, need: [['name']] },
  alert: { name: 'Heads up', fields: { level: e('info', 'ok', 'warn', 'danger'), text: t(200), action: t(120) }, need: [['text']] },
  goal: { name: 'Goal', fields: { goal: t(80), due: day, milestones: a(o({ label: t(60), done: b }, ['label']), 8) }, need: [['goal']] },
  sleep: { name: 'Sleep', fields: { night: t(30), stages: a(o({ stage: e('awake', 'rem', 'core', 'deep'), minutes: n(0) }, ['stage', 'minutes']), 60), score: n(0, 100), bed: t(12), wake: t(12) }, need: [['stages', 1]] },
  // Twenty niche ones (Dec 17): race day, the pool, the mat, the camera, the Army and the classroom.
  fuelclock: { name: 'Race fueling', fields: { hours: a(o({ hour: t(12), carbs: n(0), fluid: n(0), sodium: n(0), note: t(40) }, ['hour']), 18), target: o({ carbs: n(0), fluid: n(0), sodium: n(0) }), fluidUnit: t(6) }, need: [['hours', 1]] },
  sweatrate: { name: 'Sweat rate', fields: { before: n(1), after: n(1), drank: n(0), minutes: n(1), unit: e('lb', 'kg'), conditions: t(60) }, need: [['before'], ['after'], ['minutes']] },
  openwater: { name: 'Open water', fields: { place: t(40), water: n(), air: n(), unit: e('f', 'c'), wind: t(30), chop: e('flat', 'light', 'moderate', 'rough'), current: t(60), sights: a(t(40), 5) }, need: [['water']] },
  cutoffs: { name: 'Cutoffs', fields: { race: t(60), legs: a(o({ leg: t(24), cutoff: hm, projected: hm }, ['leg', 'cutoff']), 8) }, need: [['legs', 1]] },
  paceband: { name: 'Pace band', fields: { race: t(40), distance: n(0.1, 200), unit: e('mi', 'km'), pace: n(60, 3600), start: n(0, 3600) }, need: [['distance'], ['pace']] },
  poolset: { name: 'Swim set', fields: { pool: e('25y', '25m', '50m'), sets: a(o({ part: t(16), reps: n(1, 60), distance: n(0, 5000), stroke: t(20), sendoff: t(10), note: t(60) }, ['reps', 'distance']), 16) }, need: [['sets', 1]] },
  css: { name: 'Swim threshold', fields: { t400: n(60, 3600), t200: n(30, 1800), unit: e('yd', 'm') }, need: [['t400'], ['t200']] },
  formcurve: { name: 'Fitness and fatigue', fields: { days: a(o({ date: day, fitness: n(0), fatigue: n(0) }, ['date', 'fitness', 'fatigue']), 120), race: day }, need: [['days', 2]] },
  wind: { name: 'Wind on the ride', fields: { from: n(0, 360), speed: n(0), gust: n(0), unit: t(6), heading: n(0, 360), route: t(40) }, need: [['from'], ['speed']] },
  caffeine: { name: 'Caffeine', fields: { doses: a(o({ at: hm, mg: n(0, 1000), label: t(30) }, ['at', 'mg']), 8), bed: hm, half: n(2, 10) }, need: [['doses', 1], ['bed']] },
  rounds: { name: 'Scorecard', fields: { sport: t(20), you: t(24), them: t(24), rounds: a(o({ you: n(0, 10), them: n(0, 10), note: t(60) }, ['you', 'them']), 12) }, need: [['rounds', 1]] },
  belt: { name: 'Belt', fields: { art: t(20), belt: e('white', 'grey', 'yellow', 'orange', 'green', 'blue', 'purple', 'brown', 'black'), stripes: n(0, 4), hours: n(0), next: n(0), since: day, working: a(t(40), 6) }, need: [['belt']] },
  exposure: { name: 'Exposure', fields: { aperture: n(0.7, 64), shutter: t(10), iso: n(25, 409600), lens: t(30), scene: t(60) }, need: [['aperture'], ['shutter'], ['iso']] },
  golden: { name: 'Light', fields: { place: t(40), date: day, blueAm: hm, sunrise: hm, goldenAm: hm, goldenPm: hm, sunset: hm, bluePm: hm }, need: [['sunrise'], ['sunset']] },
  shotlist: { name: 'Shot list', fields: { client: t(40), shots: a(o({ shot: t(60), lens: t(20), done: b, must: b }, ['shot']), 20) }, need: [['shots', 1]] },
  accountability: { name: 'Accountability', fields: { unit: t(40), time: t(20), assigned: n(0), items: a(o({ label: t(30), count: n(0), names: a(t(30), 8) }, ['label', 'count']), 8) }, need: [['assigned'], ['items', 1]] },
  opord: { name: 'Order', fields: { situation: t(300), mission: t(240), execution: t(400), sustainment: t(240), command: t(240) }, need: [['mission']] },
  landnav: { name: 'Land nav', fields: { pace: n(30, 200), mils: b, legs: a(o({ from: t(16), to: t(16), azimuth: n(0, 6400), meters: n(1, 20000), note: t(60) }, ['to', 'azimuth', 'meters']), 10) }, need: [['legs', 1]] },
  phonetic: { name: 'Phonetic', fields: { text: t(40) }, need: [['text']] },
  grades: { name: 'Grade math', fields: { course: t(30), target: n(0, 100), items: a(o({ label: t(30), weight: n(0), score: n(0, 120) }, ['label', 'weight']), 12) }, need: [['items', 1]] },
} satisfies Record<string, Kind>;

export type MoreKind = keyof typeof MORE;
export type MoreVisual = { type: MoreKind; title: string; [field: string]: unknown };

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

function realDay(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return undefined;
  const at = new Date(`${value.trim()}T12:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value.trim() ? value.trim() : undefined;
}

function clean(value: unknown, spec: Spec): unknown {
  switch (spec.k) {
    case 't': {
      if (typeof value !== 'string' && typeof value !== 'number') return undefined;
      const text = spec.max > 400 ? String(value).replace(/\r/g, '').trimEnd() : String(value).replace(/\s+/g, ' ').trim();
      if (!text) return undefined;
      return text.length > spec.max ? `${text.slice(0, spec.max - 1).trimEnd()}\u2026` : text;
    }
    case 'n': {
      const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
      if (typeof num !== 'number' || !Number.isFinite(num)) return undefined;
      if (spec.min !== undefined && num < spec.min) return spec.min;
      if (spec.max !== undefined && num > spec.max) return spec.max;
      return num;
    }
    case 'b':
      return typeof value === 'boolean' ? value : undefined;
    case 'e':
      return typeof value === 'string' && spec.of.includes(value.toLowerCase()) ? value.toLowerCase() : undefined;
    case 'day':
      return realDay(value);
    case 'hm': {
      if (typeof value !== 'string') return undefined;
      const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
      if (!m || Number(m[1]) > 24 || Number(m[2]) > 59) return undefined;
      return `${m[1].padStart(2, '0')}:${m[2]}`;
    }
    case 'a': {
      if (!Array.isArray(value)) return undefined;
      // Booleans in a list keep their place, so a habit's week stays aligned.
      if (spec.of.k === 'b') return value.slice(0, spec.max).map((item) => item === true);
      const list = value.map((item) => clean(item, spec.of)).filter((item) => item !== undefined).slice(0, spec.max);
      return list;
    }
    case 'o': {
      const raw = asRecord(value);
      if (!raw) return undefined;
      const out: Record<string, unknown> = {};
      for (const [key, inner] of Object.entries(spec.fields)) {
        const got = clean(raw[key], inner);
        if (got !== undefined && !(Array.isArray(got) && got.length === 0)) out[key] = got;
      }
      return (spec.need ?? []).every((key) => out[key] !== undefined) ? out : undefined;
    }
  }
}

/** The brain's JSON for one of the seventy, cleaned, or null when it is not one or lacks what it needs. */
export function readMore(type: string, raw: Record<string, unknown>, title: string): MoreVisual | null {
  if (!isMore(type)) return null;
  const kind: Kind = MORE[type];
  const out: MoreVisual = { type, title: title || kind.name };
  for (const [key, spec] of Object.entries(kind.fields)) {
    const got = clean(raw[key], spec);
    if (got !== undefined && !(Array.isArray(got) && got.length === 0)) out[key] = got;
  }
  for (const [key, least] of kind.need) {
    const got = out[key];
    if (got === undefined) return null;
    if (least !== undefined && (!Array.isArray(got) || got.length < least)) return null;
  }
  if (type === 'matrix' && !['now', 'plan', 'hand', 'drop'].some((key) => out[key] !== undefined)) return null;
  if (type === 'gauge' && !((out.max as number) > (out.min as number))) return null;
  if (type === 'grades' && !(out.items as Array<{ weight: number }>).some((item) => item.weight > 0)) return null;
  if (type === 'css' && !((out.t400 as number) > (out.t200 as number))) return null;
  if (type === 'phonetic' && !/[a-z0-9]/i.test(out.text as string)) return null;
  if (type === 'decision') {
    const width = (out.options as string[]).length;
    out.criteria = (out.criteria as Array<{ scores: number[] }>).filter((c) => c.scores.length === width);
    if (!(out.criteria as unknown[]).length) return null;
  }
  return out;
}

export const isMore = (type: unknown): type is MoreKind => typeof type === 'string' && Object.prototype.hasOwnProperty.call(MORE, type);
