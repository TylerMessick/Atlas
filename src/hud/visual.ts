export interface Question {
  question: string;
  options: string[];
  answer: number;
  why?: string;
}

/** One graphic on the dashboard, as the brain describes it. */
export type Visual =
  | { type: 'timeline'; title: string; steps: Array<{ time?: string; label: string }> }
  | { type: 'list'; title: string; items: string[] }
  | { type: 'compare'; title: string; columns: string[]; rows: Array<{ label: string; values: string[] }> }
  | { type: 'stats'; title: string; stats: Array<{ value: string; label: string }> }
  | { type: 'bars'; title: string; unit?: string; bars: Array<{ label: string; value: number }> }
  | { type: 'note'; title: string; body: string; example?: string }
  | { type: 'quiz'; title: string; questions: Question[] }
  | { type: 'choices'; title: string; prompt?: string; options: string[] }
  | { type: 'flashcards'; title: string; cards: Array<{ front: string; back: string }> }
  | { type: 'progress'; title: string; value: number; target: number; unit?: string }
  | { type: 'timer'; title: string; minutes: number }
  | { type: 'proscons'; title: string; pros: string[]; cons: string[] }
  | { type: 'clear' };

export type Drawn = Exclude<Visual, { type: 'clear' }>;

export interface Card {
  id: number;
  side: 'left' | 'right';
  visual: Drawn;
}

const DEFAULT_TITLE: Record<Drawn['type'], string> = {
  timeline: 'Timeline',
  list: 'List',
  compare: 'Compare',
  stats: 'Numbers',
  bars: 'Chart',
  note: 'Note',
  quiz: 'Quiz',
  choices: 'Your call',
  flashcards: 'Flashcards',
  progress: 'Progress',
  timer: 'Timer',
  proscons: 'For and against',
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

/**
 * Turns the brain's JSON into a graphic the board can draw, or null. The brain
 * is not trusted to get the shape right: everything is checked, clipped and capped.
 */
export function parseVisual(raw: string): Visual | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, ''));
  } catch {
    return null;
  }
  const v = record(parsed);
  const type = v.type;
  if (type === 'clear') return { type: 'clear' };
  if (typeof type !== 'string' || !(type in DEFAULT_TITLE)) return null;
  const title = text(v.title, 60) || DEFAULT_TITLE[type as Drawn['type']];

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
        .slice(0, 8);
      return steps.length >= 2 ? { type, title, steps } : null;
    }
    case 'list': {
      const items = array(v.items)
        .map((item) => text(item, 90))
        .filter(Boolean)
        .slice(0, 8);
      return items.length ? { type, title, items } : null;
    }
    case 'compare': {
      const columns = array(v.columns)
        .map((c) => text(c, 28))
        .filter(Boolean)
        .slice(0, 3);
      const rows = array(v.rows)
        .map((r) => {
          const row = record(r);
          const values = array(row.values).map((value) => text(value, 48));
          return { label: text(row.label, 28), values: columns.map((_, i) => values[i] ?? '') };
        })
        .filter((row) => row.label && row.values.some(Boolean))
        .slice(0, 6);
      return columns.length >= 2 && rows.length ? { type, title, columns, rows } : null;
    }
    case 'stats': {
      const stats = array(v.stats)
        .map((s) => ({ value: text(record(s).value, 12), label: text(record(s).label, 32) }))
        .filter((s) => s.value)
        .slice(0, 4);
      return stats.length ? { type, title, stats } : null;
    }
    case 'bars': {
      const bars = array(v.bars)
        .map((b) => ({ label: text(record(b).label, 28), value: record(b).value }))
        .filter((b): b is { label: string; value: number } => Boolean(b.label) && typeof b.value === 'number' && Number.isFinite(b.value) && b.value >= 0)
        .slice(0, 6);
      if (bars.length < 2) return null;
      const unit = text(v.unit, 8);
      return unit ? { type, title, unit, bars } : { type, title, bars };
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
    default:
      return null;
  }
}

/**
 * The board after one more graphic. A title already on the board is replaced
 * where it stands; otherwise the graphic goes to the emptier side and the
 * oldest one leaves once there are more than `max`.
 */
export function placeCard(cards: Card[], visual: Visual, id: number, max = 4): Card[] {
  if (visual.type === 'clear') return [];
  const same = cards.findIndex((card) => card.visual.title.toLowerCase() === visual.title.toLowerCase());
  if (same !== -1) return cards.map((card, i) => (i === same ? { id, side: card.side, visual } : card));
  const kept = cards.length >= max ? cards.slice(cards.length - max + 1) : cards;
  const left = kept.filter((card) => card.side === 'left').length;
  return [...kept, { id, side: left <= kept.length - left ? 'left' : 'right', visual }];
}
