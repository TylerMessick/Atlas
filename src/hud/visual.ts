import { dayFrom } from './tracker';
import { isMore, readMore, type MoreKind, type MoreVisual } from './more';

export interface Question {
  question: string;
  options: string[];
  answer: number;
  why?: string;
}

/** One graphic on the dashboard, as the brain describes it. */
export type Visual =
  | { type: 'timeline'; title: string; steps: Array<{ time?: string; label: string }> }
  | { type: 'list'; title: string; items: string[]; ticked?: number[] }
  | { type: 'compare'; title: string; columns: string[]; rows: Array<{ label: string; values: string[] }> }
  | { type: 'stats'; title: string; stats: Array<{ value: string; label: string }> }
  | { type: 'bars'; title: string; unit?: string; bars: Array<{ label: string; value: number }> }
  /** A record log: every entry as a row, with headline figures above it. */
  | { type: 'table'; title: string; columns: string[]; rows: string[][]; summary?: Array<{ value: string; label: string }>; note?: string }
  /** A trend over time. `shown` is how a point's value reads, such as a pace; `lowerIsBetter` turns the best point the other way. */
  | { type: 'line'; title: string; unit?: string; points: Array<{ label: string; value: number; shown?: string }>; lowerIsBetter?: boolean }
  | { type: 'note'; title: string; body: string; example?: string }
  | { type: 'quiz'; title: string; questions: Question[] }
  | { type: 'choices'; title: string; prompt?: string; options: string[] }
  | { type: 'flashcards'; title: string; cards: Array<{ front: string; back: string }> }
  | { type: 'progress'; title: string; value: number; target: number; unit?: string }
  | { type: 'timer'; title: string; minutes: number }
  | { type: 'proscons'; title: string; pros: string[]; cons: string[] }
  /** Pictures the board fetches: each by name (`q`, from an encyclopedia) or from a web page (`page`, that page's own picture). */
  | { type: 'images'; title: string; items: PictureItem[] }
  /** A calendar of the days he did something. `undo` only travels with a request to take days off. */
  | { type: 'tracker'; title: string; done: string[]; undo?: string[]; from?: string }
  /** One of the fifty extra kinds in more.ts. */
  | MoreVisual
  /** Not a graphic: keep the one with this title on the board, or let it go. */
  | { type: 'keep'; title: string; on: boolean }
  | { type: 'clear' };

export type PictureItem = { q: string; label?: string } | { page: string; label?: string };

export type Drawn = Exclude<Visual, { type: 'clear' } | { type: 'keep' }>;
/** What the brain sent: a graphic or a request, and whether it asked for the graphic to stay. */
export type Parsed = Visual & { keep?: true };

export interface Card {
  id: number;
  side: 'left' | 'right';
  visual: Drawn;
  /** He asked for this one to stay: it survives a clear, newer graphics and a reload. */
  kept?: boolean;
}

/** A log card holds every entry he asked for, up to this many. */
export const MAX_TABLE_ROWS = 60;
export const MAX_TABLE_COLUMNS = 6;
export const MAX_LINE_POINTS = 30;

/** How many graphics can be kept at once, so the board always has room for what the conversation brings. */
export const MAX_KEPT = 4;

const DEFAULT_TITLE: Record<Exclude<Drawn['type'], MoreKind>, string> = {
  timeline: 'Timeline',
  list: 'List',
  compare: 'Compare',
  stats: 'Numbers',
  bars: 'Chart',
  table: 'Log',
  line: 'Trend',
  note: 'Note',
  quiz: 'Quiz',
  choices: 'Your call',
  flashcards: 'Flashcards',
  progress: 'Progress',
  timer: 'Timer',
  proscons: 'For and against',
  images: 'Pictures',
  tracker: 'Tracker',
};

/** Text or a number becomes clipped text; anything else, or nothing, becomes ''. */
function text(value: unknown, max: number): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  const clean = String(value).replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}\u2026` : clean;
}

const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

function question(raw: unknown): Question | null {
  const q = record(raw);
  const asked = text(q.question, 200);
  const options = array(q.options)
    .map((o) => text(o, 90))
    .slice(0, 4);
  const answer = q.answer;
  if (!asked || options.length < 2 || options.some((o) => !o)) return null;
  if (typeof answer !== 'number' || !Number.isInteger(answer) || answer < 0 || answer >= options.length) return null;
  const why = text(q.why, 200);
  return why ? { question: asked, options, answer, why } : { question: asked, options, answer };
}

const amount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function securePage(value: unknown): string {
  if (typeof value !== 'string' || value.length > 500) return '';
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

/**
 * Turns the brain's JSON into a graphic the board can draw, or null. The brain
 * is not trusted to get the shape right: everything is checked, clipped and capped.
 */
export function parseVisual(raw: string, today: Date = new Date()): Parsed | null {
  const visual = read(raw, today);
  if (!visual || visual.type === 'clear' || visual.type === 'keep') return visual;
  let asked: unknown;
  try {
    asked = record(JSON.parse(raw.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, ''))).keep;
  } catch {
    asked = false;
  }
  return asked === true ? { ...visual, keep: true } : visual;
}

function days(value: unknown, today: Date): string[] {
  const found = array(value)
    .map((day) => dayFrom(day, today))
    .filter((day): day is string => day !== null);
  return [...new Set(found)].sort();
}

function read(raw: string, today: Date): Visual | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, ''));
  } catch {
    return null;
  }
  const v = record(parsed);
  const type = v.type;
  if (type === 'clear') return { type: 'clear' };
  if (type === 'keep' || type === 'release') {
    const named = text(v.title, 60);
    return named ? { type: 'keep', title: named, on: type === 'keep' } : null;
  }
  if (isMore(type)) return readMore(type, v, text(v.title, 60));
  if (typeof type !== 'string' || !(type in DEFAULT_TITLE)) return null;
  const title = text(v.title, 60) || DEFAULT_TITLE[type as Exclude<Drawn['type'], MoreKind>];

  switch (type) {
    case 'timeline': {
      const steps = array(v.steps)
        .map((s) => {
          const step = record(s);
          const label = text(step.label, 90);
          const time = text(step.time, 16);
          return label ? (time ? { time, label } : { label }) : null;
        })
        .filter((s): s is { time?: string; label: string } => s !== null)
        .slice(0, 12);
      return steps.length >= 2 ? { type, title, steps } : null;
    }
    case 'list': {
      const items = array(v.items)
        .map((item) => text(item, 120))
        .filter(Boolean)
        .slice(0, 15);
      if (!items.length) return null;
      // Which entries he has ticked; only the page writes this, when it saves a kept list.
      const ticked = [...new Set(array(v.ticked).filter((i): i is number => typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < items.length))].sort((a, b) => a - b);
      return ticked.length ? { type, title, items, ticked } : { type, title, items };
    }
    case 'compare': {
      const columns = array(v.columns)
        .map((c) => text(c, 28))
        .filter(Boolean)
        .slice(0, 4);
      const rows = array(v.rows)
        .map((r) => {
          const row = record(r);
          const values = array(row.values).map((value) => text(value, 48));
          return { label: text(row.label, 28), values: columns.map((_, i) => values[i] ?? '') };
        })
        .filter((row) => row.label && row.values.some(Boolean))
        .slice(0, 10);
      return columns.length >= 2 && rows.length ? { type, title, columns, rows } : null;
    }
    case 'stats': {
      const stats = array(v.stats)
        .map((s) => ({ value: text(record(s).value, 12), label: text(record(s).label, 32) }))
        .filter((s) => s.value)
        .slice(0, 6);
      return stats.length ? { type, title, stats } : null;
    }
    case 'bars': {
      const bars = array(v.bars)
        .map((b) => ({ label: text(record(b).label, 28), value: record(b).value }))
        .filter((b): b is { label: string; value: number } => Boolean(b.label) && typeof b.value === 'number' && Number.isFinite(b.value) && b.value >= 0)
        .slice(0, 12);
      if (bars.length < 2) return null;
      const unit = text(v.unit, 8);
      return unit ? { type, title, unit, bars } : { type, title, bars };
    }
    case 'table': {
      const columns = array(v.columns)
        .map((c) => text(c, 20))
        .filter(Boolean)
        .slice(0, MAX_TABLE_COLUMNS);
      if (columns.length < 2) return null;
      const rows = array(v.rows)
        .map((r) => {
          // A row may come as a list of cells or as an object keyed by column name.
          const cells = Array.isArray(r) ? r : columns.map((column) => record(r)[column]);
          return columns.map((_, i) => text(cells[i], 28));
        })
        .filter((row) => row.some(Boolean))
        .slice(0, MAX_TABLE_ROWS);
      if (!rows.length) return null;
      const summary = array(v.summary)
        .map((s) => ({ value: text(record(s).value, 12), label: text(record(s).label, 24) }))
        .filter((s) => s.value && s.label)
        .slice(0, 4);
      const note = text(v.note, 160);
      return { type, title, columns, rows, ...(summary.length ? { summary } : {}), ...(note ? { note } : {}) };
    }
    case 'line': {
      const points = array(v.points)
        .map((p) => {
          const point = record(p);
          const label = text(point.label, 16);
          const value = point.value;
          if (!label || !amount(value)) return null;
          const shown = text(point.shown, 12);
          return shown ? { label, value, shown } : { label, value };
        })
        .filter((p): p is { label: string; value: number; shown?: string } => p !== null)
        .slice(0, MAX_LINE_POINTS);
      if (points.length < 2) return null;
      const unit = text(v.unit, 10);
      return { type, title, points, ...(unit ? { unit } : {}), ...(v.lowerIsBetter === true ? { lowerIsBetter: true } : {}) };
    }
    case 'note': {
      const body = text(v.body, 240);
      if (!body) return null;
      const example = text(v.example, 160);
      return example ? { type, title, body, example } : { type, title, body };
    }
    case 'quiz': {
      // One question on its own is accepted as a set of one.
      const questions = (Array.isArray(v.questions) ? v.questions : [v])
        .map(question)
        .filter((q): q is Question => q !== null)
        .slice(0, 8);
      return questions.length ? { type, title, questions } : null;
    }
    case 'choices': {
      const options = array(v.options)
        .map((o) => text(o, 60))
        .filter(Boolean)
        .slice(0, 5);
      if (options.length < 2) return null;
      const prompt = text(v.prompt, 160);
      return prompt ? { type, title, prompt, options } : { type, title, options };
    }
    case 'flashcards': {
      const cards = array(v.cards)
        .map((c) => ({ front: text(record(c).front, 120), back: text(record(c).back, 200) }))
        .filter((c) => c.front && c.back)
        .slice(0, 12);
      return cards.length ? { type, title, cards } : null;
    }
    case 'progress': {
      const { value, target } = v;
      if (!amount(value) || !amount(target) || value < 0 || target <= 0) return null;
      const unit = text(v.unit, 12);
      return unit ? { type, title, value, target, unit } : { type, title, value, target };
    }
    case 'timer': {
      const minutes = v.minutes;
      if (!amount(minutes) || minutes < 0.5 || minutes > 180) return null;
      return { type, title, minutes };
    }
    case 'proscons': {
      const side = (items: unknown) =>
        array(items)
          .map((item) => text(item, 90))
          .filter(Boolean)
          .slice(0, 5);
      const pros = side(v.pros);
      const cons = side(v.cons);
      return pros.length && cons.length ? { type, title, pros, cons } : null;
    }
    case 'images': {
      // One picture may be given on its own as "q"; an entry may be just the name to look up.
      const items = (Array.isArray(v.items) ? v.items : [v])
        .map((item) => {
          const entry = record(typeof item === 'object' ? item : { q: item });
          const label = text(entry.label, 40);
          if (entry.page !== undefined) {
            // A web page to take the picture from. Only a secure address is kept; the server checks it again before reading it.
            const page = securePage(entry.page);
            return page ? (label ? { page, label } : { page }) : null;
          }
          const q = text(entry.q, 80);
          return q ? (label ? { q, label } : { q }) : null;
        })
        .filter((item): item is PictureItem => item !== null)
        .slice(0, 4);
      return items.length ? { type, title, items } : null;
    }
    case 'tracker': {
      const done = days(v.done, today);
      const undo = days(v.undo, today);
      // The list in his records that the calendar fills from, by name.
      const named = text(v.from, 30).toLowerCase();
      const from = /^[a-z0-9][a-z0-9 ]*$/.test(named) ? { from: named } : {};
      return undo.length ? { type, title, done, undo, ...from } : { type, title, done, ...from };
    }
    default:
      return null;
  }
}

const sameTitle = (card: Card, title: string) => card.visual.title.toLowerCase() === title.toLowerCase();

/**
 * The board after one more graphic or request. A title already on the board is
 * replaced where it stands; otherwise the graphic goes to the emptier side.
 * Kept graphics never leave on their own: a clear and the arrival of newer
 * ones only move the passing graphics, oldest first, and there is always room
 * for two of those however many are kept.
 */
export function placeCard(cards: Card[], visual: Parsed, id: number, max = 4): Card[] {
  if (visual.type === 'clear') return cards.filter((card) => card.kept);
  const keptNow = cards.filter((card) => card.kept).length;

  if (visual.type === 'keep') {
    return cards.map((card) => {
      if (!sameTitle(card, visual.title)) return card;
      if (!visual.on) return { id: card.id, side: card.side, visual: card.visual };
      return card.kept || keptNow >= MAX_KEPT ? card : { ...card, kept: true };
    });
  }

  const { keep, ...rest } = visual;
  const drawn = rest as Drawn;
  const wantsKept = keep === true || drawn.type === 'tracker';

  const same = cards.findIndex((card) => sameTitle(card, drawn.title));
  if (same !== -1) {
    return cards.map((card, i) => {
      if (i !== same) return card;
      const kept = card.kept || (wantsKept && keptNow < MAX_KEPT);
      if (drawn.type === 'tracker' && card.visual.type === 'tracker') {
        // Marking a day adds to the calendar that is already there, which keeps its place and its title.
        const off = new Set(drawn.undo ?? []);
        const done = [...new Set([...card.visual.done, ...drawn.done])].filter((day) => !off.has(day)).sort();
        const from = drawn.from ?? card.visual.from;
        return { ...card, ...(kept ? { kept } : {}), visual: { type: 'tracker', title: card.visual.title, done, ...(from ? { from } : {}) } };
      }
      return { id, side: card.side, ...(kept ? { kept } : {}), visual: stored(drawn) };
    });
  }

  const kept = wantsKept && keptNow < MAX_KEPT;
  const keptAfter = keptNow + (kept ? 1 : 0);
  const passingRoom = Math.max(max, keptAfter + 2) - keptAfter - (kept ? 0 : 1);
  const passing = cards.filter((card) => !card.kept);
  const leaving = new Set(passing.slice(0, Math.max(0, passing.length - passingRoom)));
  const staying = cards.filter((card) => !leaving.has(card));
  const left = staying.filter((card) => card.side === 'left').length;
  return [...staying, { id, side: left <= staying.length - left ? 'left' : 'right', ...(kept ? { kept } : {}), visual: stored(drawn) }];
}

/** A graphic as the board holds it: a tracker never carries its "take these days off" list. */
function stored(drawn: Drawn): Drawn {
  if (drawn.type !== 'tracker') return drawn;
  const off = new Set(drawn.undo ?? []);
  return { type: 'tracker', title: drawn.title, done: drawn.done.filter((day) => !off.has(day)), ...(drawn.from ? { from: drawn.from } : {}) };
}
