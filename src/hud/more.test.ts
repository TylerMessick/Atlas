import { expect, test } from 'vitest';
import { MORE } from './more';
import { SAMPLES } from './more.samples';
import { parseVisual } from './visual';

test('there are fifty new kinds, each with a sample', () => {
  expect(Object.keys(MORE)).toHaveLength(50);
  expect(Object.keys(SAMPLES).sort()).toEqual(Object.keys(MORE).sort());
});

test.each(Object.keys(MORE))('%s reads its sample and reads the same again from storage', (kind) => {
  const first = parseVisual(JSON.stringify(SAMPLES[kind]));
  expect(first, kind).not.toBeNull();
  expect(first?.type).toBe(kind);
  const again = parseVisual(JSON.stringify(first));
  expect(again).toEqual(first);
});

test.each(Object.keys(MORE))('%s with nothing in it is not drawn', (kind) => {
  if (kind === 'matrix') {
    expect(parseVisual('{"type":"matrix"}')).toBeNull();
    return;
  }
  expect(parseVisual(JSON.stringify({ type: kind, title: 'Empty' }))).toBeNull();
});

test('junk is dropped and limits hold', () => {
  const v = parseVisual(JSON.stringify({ type: 'leaderboard', rows: Array.from({ length: 40 }, (_, i) => ({ name: `P${i}`, value: i, evil: '<script>' })) }));
  expect(v?.type).toBe('leaderboard');
  const rows = (v as unknown as { rows: Array<Record<string, unknown>> }).rows;
  expect(rows).toHaveLength(15);
  expect(rows[0]).toEqual({ name: 'P0', value: '0' });
  expect(parseVisual('{"type":"gauge","value":5,"min":10,"max":10}')).toBeNull();
  expect(parseVisual('{"type":"countdown","date":"2027-02-30"}')).toBeNull();
  expect(parseVisual('{"type":"decision","options":["A","B"],"criteria":[{"name":"x","weight":2,"scores":[1]}]}')).toBeNull();
});
