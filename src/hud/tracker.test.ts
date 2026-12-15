import { expect, test } from 'vitest';
import { dayFrom, doneIn, isoDay, monthGrid, recordDays, streak } from './tracker';

const noon = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12);
const today = noon(2026, 12, 15);

test('names a day the way the tracker stores it', () => {
  expect(isoDay(today)).toBe('2026-12-15');
  expect(isoDay(noon(2026, 1, 5))).toBe('2026-01-05');
});

test('understands today, yesterday and written dates', () => {
  expect(dayFrom('today', today)).toBe('2026-12-15');
  expect(dayFrom('Yesterday', today)).toBe('2026-12-14');
  expect(dayFrom('2026-12-01', today)).toBe('2026-12-01');
  expect(dayFrom('yesterday', noon(2027, 1, 1))).toBe('2026-12-31');
});

test('refuses days that do not exist, days still to come and anything else', () => {
  expect(dayFrom('2026-02-30', today)).toBeNull();
  expect(dayFrom('2026-12-16', today)).toBeNull();
  expect(dayFrom('2019-01-01', today)).toBeNull();
  expect(dayFrom('12/15/2026', today)).toBeNull();
  expect(dayFrom(20261215, today)).toBeNull();
});

test('counts the days in a row up to today', () => {
  expect(streak(['2026-12-13', '2026-12-14', '2026-12-15'], today)).toBe(3);
  expect(streak(['2026-12-10', '2026-12-14', '2026-12-15'], today)).toBe(2);
  expect(streak([], today)).toBe(0);
});

test('a run that reached yesterday still counts until today is over', () => {
  expect(streak(['2026-12-13', '2026-12-14'], today)).toBe(2);
  expect(streak(['2026-12-12', '2026-12-13'], today)).toBe(0);
});

test('a run carries across the turn of a month', () => {
  expect(streak(['2026-11-29', '2026-11-30', '2026-12-01'], noon(2026, 12, 1))).toBe(3);
});

test('lays a month out in weeks that start on Sunday', () => {
  // December 2026 starts on a Tuesday and has 31 days.
  const grid = monthGrid(2026, 11);
  expect(grid.slice(0, 4)).toEqual([null, null, 1, 2]);
  expect(grid.at(-1)).toBe(31);
  expect(grid.filter((cell) => cell !== null)).toHaveLength(31);
  // February 2026 starts on a Sunday: no blanks.
  expect(monthGrid(2026, 1)[0]).toBe(1);
});

test('counts the marked days in one month', () => {
  expect(doneIn(['2026-11-30', '2026-12-01', '2026-12-15'], 2026, 11)).toBe(2);
});

const records = { run: ['2026-11-14', '2026-11-17'], lifting: ['2026-12-02'], 'any training': ['2026-11-14'] };

test('a tracker draws on the list of days it names in his records', () => {
  expect(recordDays({ title: 'Cardio', from: 'run' }, records)).toEqual(['2026-11-14', '2026-11-17']);
  expect(recordDays({ title: 'Everything', from: 'Any Training' }, records)).toEqual(['2026-11-14']);
});

test('a tracker that names no list uses one whose name matches its title, singular or plural', () => {
  expect(recordDays({ title: 'Runs' }, records)).toEqual(['2026-11-14', '2026-11-17']);
  expect(recordDays({ title: ' lifting ' }, records)).toEqual(['2026-12-02']);
  expect(recordDays({ title: 'Reading' }, records)).toEqual([]);
  expect(recordDays({ title: 'Runs', from: 'not a list' }, records)).toEqual(['2026-11-14', '2026-11-17']);
  expect(recordDays({ title: 'Runs' }, {})).toEqual([]);
});
