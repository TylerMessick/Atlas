import { expect, test } from 'vitest';
import { parseVisual, placeCard, type Card, type Visual } from './visual';

test('reads a timeline, with or without times', () => {
  expect(
    parseVisual('{"type":"timeline","title":"Tonight","steps":[{"time":"7:30","label":"Reading"},{"label":"Problem set"}]}'),
  ).toEqual({ type: 'timeline', title: 'Tonight', steps: [{ time: '7:30', label: 'Reading' }, { label: 'Problem set' }] });
});

test('reads a list and drops entries that are not text', () => {
  expect(parseVisual('{"type":"list","title":"Due","items":["Reading",null,"",42,"Essay"]}')).toEqual({
    type: 'list',
    title: 'Due',
    items: ['Reading', '42', 'Essay'],
  });
});

test('reads a comparison and squares off short rows', () => {
  expect(
    parseVisual('{"type":"compare","title":"Laptops","columns":["A","B"],"rows":[{"label":"Price","values":["$1"]}]}'),
  ).toEqual({ type: 'compare', title: 'Laptops', columns: ['A', 'B'], rows: [{ label: 'Price', values: ['$1', ''] }] });
});

test('reads numbers whether they arrive as text or as numbers', () => {
  expect(parseVisual('{"type":"stats","title":"Run","stats":[{"value":42,"label":"km"},{"value":"6:00","label":"mile"}]}')).toEqual({
    type: 'stats',
    title: 'Run',
    stats: [
      { value: '42', label: 'km' },
      { value: '6:00', label: 'mile' },
    ],
  });
});

test('reads bars and leaves out values that are not real amounts', () => {
  expect(
    parseVisual('{"type":"bars","title":"Macros","unit":"g","bars":[{"label":"Protein","value":180},{"label":"x","value":"lots"},{"label":"Carbs","value":220},{"label":"y","value":-4}]}'),
  ).toEqual({
    type: 'bars',
    title: 'Macros',
    unit: 'g',
    bars: [
      { label: 'Protein', value: 180 },
      { label: 'Carbs', value: 220 },
    ],
  });
});

test('reads a note', () => {
  expect(parseVisual('{"type":"note","title":"le rendez-vous","body":"appointment","example":"J\'ai un rendez-vous."}')).toEqual({
    type: 'note',
    title: 'le rendez-vous',
    body: 'appointment',
    example: "J'ai un rendez-vous.",
  });
});

test('reads a quiz set, and a single question as a set of one', () => {
  const q = { question: 'Capital of France?', options: ['Lyon', 'Paris'], answer: 1, why: 'Seat of government.' };
  expect(parseVisual(JSON.stringify({ type: 'quiz', title: 'Check', questions: [q, { question: 'Bad', options: ['a'], answer: 0 }] }))).toEqual({
    type: 'quiz',
    title: 'Check',
    questions: [q],
  });
  expect(parseVisual(JSON.stringify({ type: 'quiz', title: 'Check', ...q }))).toEqual({ type: 'quiz', title: 'Check', questions: [q] });
});

test('reads choices, flashcards, progress, a timer and for-and-against', () => {
  expect(parseVisual('{"type":"choices","title":"First","prompt":"Which one?","options":["Trail app","Habit tracker"]}')).toEqual({
    type: 'choices',
    title: 'First',
    prompt: 'Which one?',
    options: ['Trail app', 'Habit tracker'],
  });
  expect(parseVisual('{"type":"flashcards","title":"Verbs","cards":[{"front":"aller","back":"to go"},{"front":"","back":"x"}]}')).toEqual({
    type: 'flashcards',
    title: 'Verbs',
    cards: [{ front: 'aller', back: 'to go' }],
  });
  expect(parseVisual('{"type":"progress","title":"Streak","value":12,"target":30,"unit":"days"}')).toEqual({
    type: 'progress',
    title: 'Streak',
    value: 12,
    target: 30,
    unit: 'days',
  });
  expect(parseVisual('{"type":"timer","title":"Problem set","minutes":50}')).toEqual({ type: 'timer', title: 'Problem set', minutes: 50 });
  expect(parseVisual('{"type":"proscons","title":"Run early","pros":["Fresh"],"cons":["Early night"]}')).toEqual({
    type: 'proscons',
    title: 'Run early',
    pros: ['Fresh'],
    cons: ['Early night'],
  });
});

test('refuses the new kinds when they have nothing usable in them', () => {
  for (const raw of [
    '{"type":"choices","title":"x","options":["only one"]}',
    '{"type":"flashcards","title":"x","cards":[]}',
    '{"type":"progress","title":"x","value":3,"target":0}',
    '{"type":"timer","title":"x","minutes":0}',
    '{"type":"timer","title":"x","minutes":"ten"}',
    '{"type":"proscons","title":"x","pros":["a"],"cons":[]}',
  ]) {
    expect(parseVisual(raw)).toBeNull();
  }
});

test('refuses a quiz whose answer is not one of its options', () => {
  expect(parseVisual('{"type":"quiz","title":"Check","question":"Q?","options":["a","b"],"answer":2}')).toBeNull();
});

test('reads the request to clear the screen', () => {
  expect(parseVisual('{"type":"clear"}')).toEqual({ type: 'clear' });
});

test('accepts JSON wrapped in a code fence', () => {
  expect(parseVisual('```json\n{"type":"clear"}\n```')).toEqual({ type: 'clear' });
});

test('gives a graphic with no title a plain one', () => {
  expect(parseVisual('{"type":"list","items":["a"]}')).toEqual({ type: 'list', title: 'List', items: ['a'] });
});

test('returns nothing for anything it cannot draw', () => {
  for (const raw of ['not json', '[]', '{"type":"spiral","title":"x"}', '{"type":"list","title":"x","items":[]}', '{"type":"timeline","title":"x","steps":[{"label":"only one"}]}']) {
    expect(parseVisual(raw)).toBeNull();
  }
});

test('clips long text and caps how many entries a graphic holds', () => {
  const long = 'x'.repeat(200);
  const items = JSON.stringify(Array.from({ length: 20 }, (_, i) => `item ${i}`));
  const visual = parseVisual(`{"type":"list","title":"${long}","items":${items}}`) as Extract<Visual, { type: 'list' }>;
  expect(visual.title.length).toBeLessThanOrEqual(60);
  expect(visual.title.endsWith('…')).toBe(true);
  expect(visual.items).toHaveLength(8);
});

const list = (title: string): Visual => ({ type: 'list', title, items: ['a'] });

test('puts the first graphic on the left and the next on the right', () => {
  let cards: Card[] = [];
  cards = placeCard(cards, list('One'), 1);
  cards = placeCard(cards, list('Two'), 2);
  expect(cards.map((c) => [c.id, c.side])).toEqual([
    [1, 'left'],
    [2, 'right'],
  ]);
});

test('a graphic with the same title replaces the old one where it stands', () => {
  let cards: Card[] = [];
  cards = placeCard(cards, list('Tonight'), 1);
  cards = placeCard(cards, list('Other'), 2);
  cards = placeCard(cards, { type: 'timeline', title: 'tonight', steps: [{ label: 'a' }, { label: 'b' }] }, 3);
  expect(cards.map((c) => [c.id, c.side, c.visual.type])).toEqual([
    [3, 'left', 'timeline'],
    [2, 'right', 'list'],
  ]);
});

test('keeps four graphics, dropping the oldest and filling its side', () => {
  let cards: Card[] = [];
  for (let id = 1; id <= 5; id += 1) cards = placeCard(cards, list(`Card ${id}`), id);
  expect(cards.map((c) => c.id)).toEqual([2, 3, 4, 5]);
  expect(cards.filter((c) => c.side === 'left')).toHaveLength(2);
  expect(cards.filter((c) => c.side === 'right')).toHaveLength(2);
});

test('clear empties the board', () => {
  const cards = placeCard(placeCard([], list('One'), 1), { type: 'clear' }, 2);
  expect(cards).toEqual([]);
});
