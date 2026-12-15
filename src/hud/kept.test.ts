import { expect, test } from 'vitest';
import { describeKept, packKept, takeServerKept, unpackKept } from './kept';
import type { Card } from './visual';

const today = new Date(2026, 11, 15, 12);
const cards: Card[] = [
  { id: 7, side: 'left', kept: true, visual: { type: 'tracker', title: 'Lifting', done: ['2026-12-13', '2026-12-14', '2026-12-15'] } },
  { id: 8, side: 'right', visual: { type: 'note', title: 'Passing', body: 'Not kept' } },
  { id: 9, side: 'right', kept: true, visual: { type: 'list', title: 'Packing', items: ['Boots', 'Gloves'] } },
];

test('only the cards he kept are packed for saving', () => {
  expect(packKept(cards)).toEqual([
    { side: 'left', visual: cards[0].visual },
    { side: 'right', visual: cards[2].visual },
  ]);
});

test('saved cards come back kept, on their side, with fresh ids', () => {
  const back = unpackKept(JSON.parse(JSON.stringify(packKept(cards))), today);
  expect(back).toEqual([
    { id: 1, side: 'left', kept: true, visual: cards[0].visual },
    { id: 2, side: 'right', kept: true, visual: cards[2].visual },
  ]);
});

test('saved data is checked like anything else: junk is dropped, never drawn', () => {
  const raw = [
    { side: 'left', visual: { type: 'tracker', title: 'Reading', done: ['2026-12-14', 'nonsense', '2031-01-01'] } },
    { side: 'up', visual: { type: 'note', title: 'Odd side', body: 'Still fine' } },
    { side: 'left', visual: { type: 'explode' } },
    'not a card',
  ];
  expect(unpackKept(raw, today)).toEqual([
    { id: 1, side: 'left', kept: true, visual: { type: 'tracker', title: 'Reading', done: ['2026-12-14'] } },
    { id: 2, side: 'right', kept: true, visual: { type: 'note', title: 'Odd side', body: 'Still fine' } },
  ]);
  expect(unpackKept('garbage', today)).toEqual([]);
  expect(unpackKept(Array.from({ length: 9 }, () => raw[1]), today)).toHaveLength(4);
});

test('tells the brain what is kept on his screen, in a line each', () => {
  expect(describeKept(cards, today)).toBe(
    'tracker "Lifting": 3 days in a row, 3 marked this month, today is marked\nlist "Packing"',
  );
  expect(describeKept([cards[1]], today)).toBe('');
});

test('what his store holds replaces the kept graphics on this device and leaves the passing ones alone', () => {
  const server = [{ side: 'right', visual: { type: 'tracker', title: 'Reading', done: ['2026-12-14'] } }];
  const merged = takeServerKept(cards, server, 20, today);
  expect(merged).toEqual([
    { id: 21, side: 'right', kept: true, visual: { type: 'tracker', title: 'Reading', done: ['2026-12-14'] } },
    cards[1],
  ]);
  // An empty store means nothing is kept any more.
  expect(takeServerKept(cards, [], 20, today)).toEqual([cards[1]]);
});

test('a passing graphic with the same title as one from the store gives way to it', () => {
  const local: Card[] = [{ id: 3, side: 'left', visual: { type: 'tracker', title: 'reading', done: [] } }];
  const server = [{ side: 'right', visual: { type: 'tracker', title: 'Reading', done: ['2026-12-14'] } }];
  expect(takeServerKept(local, server, 5, today).map((card) => card.id)).toEqual([6]);
});

test('the brain is told where a tracker stands counting the days from his records too', () => {
  const runs: Card[] = [{ id: 1, side: 'left', kept: true, visual: { type: 'tracker', title: 'Runs', done: ['2026-12-15'] } }];
  expect(describeKept(runs, today, { run: ['2026-12-13', '2026-12-14', '2026-11-30'] })).toBe('tracker "Runs": 3 days in a row, 3 marked this month, today is marked, filled from his records');
});
