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
  expect(visual.items).toHaveLength(15);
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

const dec15 = new Date(2026, 11, 15, 12);

test('reads pictures to look up, given as entries or as plain names', () => {
  expect(parseVisual('{"type":"images","title":"Fighters","items":[{"q":"Lockheed Martin F-35 Lightning II","label":"F-35"},"F-22 Raptor",{"label":"no query"},7]}')).toEqual({
    type: 'images',
    title: 'Fighters',
    items: [{ q: 'Lockheed Martin F-35 Lightning II', label: 'F-35' }, { q: 'F-22 Raptor' }, { q: '7' }],
  });
  expect(parseVisual('{"type":"images","title":"Eiffel Tower","q":"Eiffel Tower"}')).toEqual({ type: 'images', title: 'Eiffel Tower', items: [{ q: 'Eiffel Tower' }] });
  expect(parseVisual('{"type":"images","title":"Nothing","items":[]}')).toBeNull();
  const many = parseVisual(JSON.stringify({ type: 'images', title: 'Many', items: ['a', 'b', 'c', 'd', 'e', 'f'] }));
  expect(many && many.type === 'images' && many.items).toHaveLength(4);
});

test('reads a tracker, turning today and yesterday into dates and dropping days that cannot be', () => {
  expect(parseVisual('{"type":"tracker","title":"Lifting","done":["today","2026-12-01","yesterday","2026-12-01","2026-13-40","2027-01-01"]}', dec15)).toEqual({
    type: 'tracker',
    title: 'Lifting',
    done: ['2026-12-01', '2026-12-14', '2026-12-15'],
  });
  expect(parseVisual('{"type":"tracker","title":"New"}', dec15)).toEqual({ type: 'tracker', title: 'New', done: [] });
  expect(parseVisual('{"type":"tracker","title":"Lifting","undo":["today"]}', dec15)).toEqual({ type: 'tracker', title: 'Lifting', done: [], undo: ['2026-12-15'] });
});

test('reads a request to keep a graphic or let it go', () => {
  expect(parseVisual('{"type":"keep","title":"Tonight"}')).toEqual({ type: 'keep', title: 'Tonight', on: true });
  expect(parseVisual('{"type":"release","title":"Tonight"}')).toEqual({ type: 'keep', title: 'Tonight', on: false });
  expect(parseVisual('{"type":"keep"}')).toBeNull();
  expect(parseVisual('{"type":"list","title":"Due","items":["Essay"],"keep":true}')).toEqual({ type: 'list', title: 'Due', items: ['Essay'], keep: true });
  expect(parseVisual('{"type":"list","title":"Due","items":["Essay"],"keep":"yes"}')).toEqual({ type: 'list', title: 'Due', items: ['Essay'] });
});

const loose = (id: number, title: string, side: Card['side'] = 'left'): Card => ({ id, side, visual: { type: 'note', title, body: 'x' } });
const keptCard = (id: number, title: string, side: Card['side'] = 'left'): Card => ({ ...loose(id, title, side), kept: true });
const note = (title: string): Visual => ({ type: 'note', title, body: 'x' });

test('a kept graphic survives a clear and is never pushed off by new ones', () => {
  const board = [keptCard(1, 'Kept', 'left'), loose(2, 'B', 'right'), loose(3, 'C', 'left'), loose(4, 'D', 'right')];
  expect(placeCard(board, { type: 'clear' }, 9).map((c) => c.visual.title)).toEqual(['Kept']);
  expect(placeCard(board, note('E'), 9).map((c) => c.visual.title)).toEqual(['Kept', 'C', 'D', 'E']);
});

test('keep and release switch a graphic by its title, whatever the capitals', () => {
  const board = [loose(1, 'Tonight'), loose(2, 'Other', 'right')];
  const after = placeCard(board, { type: 'keep', title: 'tonight', on: true }, 9);
  expect(after.map((c) => Boolean(c.kept))).toEqual([true, false]);
  expect(after[0].id).toBe(1);
  expect(placeCard(after, { type: 'keep', title: 'Tonight', on: false }, 10).some((c) => c.kept)).toBe(false);
  expect(placeCard(board, { type: 'keep', title: 'Missing', on: true }, 9)).toEqual(board);
});

test('a graphic that asks to be kept arrives kept, and stays kept when it is updated', () => {
  const first = placeCard([], { type: 'list', title: 'Due', items: ['Essay'], keep: true }, 1);
  expect(first).toEqual([{ id: 1, side: 'left', kept: true, visual: { type: 'list', title: 'Due', items: ['Essay'] } }]);
  const updated = placeCard(first, { type: 'list', title: 'Due', items: ['Essay', 'Reading'] }, 2);
  expect(updated[0]).toMatchObject({ kept: true, visual: { items: ['Essay', 'Reading'] } });
});

test('a tracker is always kept, and marking a day adds to what is there', () => {
  const start = placeCard([], { type: 'tracker', title: 'Lifting', done: ['2026-12-13'] }, 1);
  expect(start[0]).toMatchObject({ id: 1, kept: true });
  const marked = placeCard(start, { type: 'tracker', title: 'lifting', done: ['2026-12-15', '2026-12-14'] }, 2);
  expect(marked).toEqual([{ id: 1, side: 'left', kept: true, visual: { type: 'tracker', title: 'Lifting', done: ['2026-12-13', '2026-12-14', '2026-12-15'] } }]);
  const undone = placeCard(marked, { type: 'tracker', title: 'Lifting', done: [], undo: ['2026-12-13'] }, 3);
  expect(undone[0].visual).toEqual({ type: 'tracker', title: 'Lifting', done: ['2026-12-14', '2026-12-15'] });
});

test('at most four graphics are kept, and there is always room for two passing ones', () => {
  const four = [keptCard(1, 'A', 'left'), keptCard(2, 'B', 'right'), keptCard(3, 'C', 'left'), keptCard(4, 'D', 'right')];
  const fifth = placeCard(four, { type: 'list', title: 'E', items: ['x'], keep: true }, 5);
  expect(fifth.map((c) => Boolean(c.kept))).toEqual([true, true, true, true, false]);
  expect(placeCard([...four, loose(5, 'E')], { type: 'keep', title: 'E', on: true }, 9).at(-1)?.kept).toBeFalsy();
  const crowded = placeCard(placeCard(fifth, note('F'), 6), note('G'), 7);
  expect(crowded.map((c) => c.visual.title)).toEqual(['A', 'B', 'C', 'D', 'F', 'G']);
});

test('a list remembers which entries are ticked, so a kept list comes back as he left it', () => {
  expect(parseVisual('{"type":"list","title":"Pack","items":["Boots","Gloves","Map"],"ticked":[2,0,2,9,-1,"1",1.5]}')).toEqual({
    type: 'list',
    title: 'Pack',
    items: ['Boots', 'Gloves', 'Map'],
    ticked: [0, 2],
  });
  expect(parseVisual('{"type":"list","title":"Pack","items":["Boots"],"ticked":[]}')).toEqual({ type: 'list', title: 'Pack', items: ['Boots'] });
});

test('a picture can also be a web page to take the picture from, if its address is a secure one', () => {
  expect(
    parseVisual(
      JSON.stringify({
        type: 'images',
        title: 'Running shoes',
        items: [
          { page: 'https://www.nike.com/t/pegasus-41', label: 'Pegasus 41' },
          { page: 'http://plain.example/shoe', label: 'Insecure' },
          { page: 'not an address' },
          { page: 'https://shop.example/p/1', q: 'ignored when a page is given' },
        ],
      }),
    ),
  ).toEqual({
    type: 'images',
    title: 'Running shoes',
    items: [{ page: 'https://www.nike.com/t/pegasus-41', label: 'Pegasus 41' }, { page: 'https://shop.example/p/1' }],
  });
});

test('a tracker can name the list in his records that it fills from, and keeps that through later marks', () => {
  expect(parseVisual('{"type":"tracker","title":"Runs","from":"Run"}', dec15)).toEqual({ type: 'tracker', title: 'Runs', done: [], from: 'run' });
  expect(parseVisual('{"type":"tracker","title":"Runs","from":"<script>"}', dec15)).toEqual({ type: 'tracker', title: 'Runs', done: [] });
  const linked = placeCard([], { type: 'tracker', title: 'Runs', done: [], from: 'run' }, 1);
  expect(linked[0].visual).toEqual({ type: 'tracker', title: 'Runs', done: [], from: 'run' });
  const marked = placeCard(linked, { type: 'tracker', title: 'Runs', done: ['2026-12-15'] }, 2);
  expect(marked[0].visual).toEqual({ type: 'tracker', title: 'Runs', done: ['2026-12-15'], from: 'run' });
  // An existing tracker gets linked when the brain names the list later.
  const plain = placeCard([], { type: 'tracker', title: 'Runs', done: ['2026-12-01'] }, 1);
  expect(placeCard(plain, { type: 'tracker', title: 'Runs', done: [], from: 'run' }, 2)[0].visual).toEqual({ type: 'tracker', title: 'Runs', done: ['2026-12-01'], from: 'run' });
});

test('a table keeps every row, fills object rows by column name and keeps blank cells', () => {
  const rows = Array.from({ length: 25 }, (_, i) => [`Day ${i + 1}`, `${i + 1}.0`, '']);
  const visual = parseVisual(JSON.stringify({ type: 'table', title: 'Runs', columns: ['Date', 'Miles', 'Pace'], rows: [...rows, { Date: 'Dec 11', Miles: '6.93', Pace: '8:56 /mi' }], summary: [{ value: '26', label: 'runs' }], note: 'Pace only for recent runs' }));
  expect(visual).toMatchObject({ type: 'table', columns: ['Date', 'Miles', 'Pace'], summary: [{ value: '26', label: 'runs' }], note: 'Pace only for recent runs' });
  if (visual?.type !== 'table') throw new Error('not a table');
  expect(visual.rows).toHaveLength(26);
  expect(visual.rows[0]).toEqual(['Day 1', '1.0', '']);
  expect(visual.rows[25]).toEqual(['Dec 11', '6.93', '8:56 /mi']);
});

test('a table needs two columns and a row, and caps both', () => {
  expect(parseVisual('{"type":"table","columns":["Only"],"rows":[["a"]]}')).toBeNull();
  expect(parseVisual('{"type":"table","columns":["A","B"],"rows":[]}')).toBeNull();
  const wide = parseVisual(JSON.stringify({ type: 'table', columns: ['1', '2', '3', '4', '5', '6', '7', '8'], rows: Array.from({ length: 90 }, () => ['x', 'y']) }));
  if (wide?.type !== 'table') throw new Error('not a table');
  expect(wide.columns).toHaveLength(6);
  expect(wide.rows).toHaveLength(60);
});

test('a trend keeps numeric points in order with how each reads', () => {
  const visual = parseVisual('{"type":"line","title":"Pace","unit":"min/mi","lowerIsBetter":true,"points":[{"label":"Nov 30","value":7.85,"shown":"7:51"},{"label":"bad","value":"x"},{"label":"Dec 11","value":8.93,"shown":"8:56"}]}');
  expect(visual).toEqual({ type: 'line', title: 'Pace', unit: 'min/mi', lowerIsBetter: true, points: [{ label: 'Nov 30', value: 7.85, shown: '7:51' }, { label: 'Dec 11', value: 8.93, shown: '8:56' }] });
  expect(parseVisual('{"type":"line","points":[{"label":"a","value":1}]}')).toBeNull();
});
